import { randomUUID } from 'node:crypto';
import { withTransaction } from '../config/database.js';
import { DRAWN_EXERCISES } from '../lib/drawn-exercises.js';
import { MUSCLES } from '../lib/exercises.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/http-error.js';
import { LIBRARY_EXERCISES } from '../lib/library-exercises.js';
import { todayIn } from '../lib/recurrence.js';
import { GOAL_CALORIES, buildProgram, type ProgramGoal, type ProgramId } from '../lib/programs.js';
import { WEEKDAYS, defaultMinimum, rampWeek, type PlanRoutine, type Place, type Weekday } from '../lib/training.js';
import { calendarService } from './calendar.service.js';
import { fitnessService } from './fitness.service.js';
import { trainingCalendar } from './training-calendar.service.js';
import { exercisesRepository } from '../repositories/exercises.repository.js';
import { trainingRepository, type PlanContent, type PlanRow } from '../repositories/training.repository.js';
import { usersRepository } from '../repositories/users.repository.js';

export interface PlanInput {
  name: string;
  place: Place;
  warmup: boolean;
  shared: boolean;
  routines: PlanRoutine[];
  days: Record<Weekday, string | null>;
}

const MAX_PLANS = 10;
const DRAWN_IDS = new Set(DRAWN_EXERCISES.map((e) => e.id));
const LIBRARY_IDS = new Set(LIBRARY_EXERCISES.map((e) => e.id));

async function userInfo(userId: string) {
  const u = await usersRepository.findById(userId);
  return { timezone: u?.timezone ?? 'UTC', locale: u?.locale === 'en' ? 'en' : 'es' };
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function toView(row: PlanRow, content: PlanContent, today: string) {
  return {
    id: row.id,
    name: row.name,
    place: row.place,
    warmup: row.warmup,
    shared: row.shared,
    program: row.program,
    active: row.active,
    // Recuperación: se informa mientras dura
    rampStart: rampWeek(row.ramp_start, today) === null ? null : row.ramp_start,
    // La descarga termina sola: pasada la fecha ya no se informa
    deloadUntil: row.deload_until && row.deload_until >= today ? row.deload_until : null,
    routines: content.routines,
    days: Object.fromEntries(WEEKDAYS.map((d) => [d, content.days[d] ?? null])) as Record<Weekday, string | null>,
    updatedAt: row.updated_at,
  };
}

/** Errores de un campo, con el mismo formato que la validación ({ error: VALIDATION, fields }) */
const fieldError = (fields: Record<string, string>) => badRequest('VALIDATION', { fields });

/** Que los ejercicios existan (los propios: visibles para mí, o ya presentes en el plan aunque se hayan borrado) y los días apunten a rutinas del plan */
async function check(userId: string, input: PlanInput, current: PlanContent | null) {
  const known = new Set(current?.routines.flatMap((r) => r.items.filter((i) => i.source === 'custom').map((i) => i.exerciseId)) ?? []);
  const visible = new Set((await exercisesRepository.visible(userId)).map((e) => e.id));
  const fields: Record<string, string> = {};
  input.routines.forEach((r, ri) =>
    r.items.forEach((i, ii) => {
      const ok =
        i.source === 'drawn'
          ? DRAWN_IDS.has(i.exerciseId)
          : i.source === 'library'
            ? LIBRARY_IDS.has(i.exerciseId)
            : visible.has(i.exerciseId) || known.has(i.exerciseId);
      if (!ok) fields[`routines.${ri}.items.${ii}.exerciseId`] = 'TRAINING_EXERCISE_INVALID';
    }),
  );
  const routineIds = new Set(input.routines.map((r) => r.id));
  for (const d of WEEKDAYS) {
    const id = input.days[d];
    if (id && !routineIds.has(id)) fields[`days.${d}`] = 'TRAINING_DAY_ROUTINE_INVALID';
  }
  if (Object.keys(fields).length) throw fieldError(fields);
}

/** Nombre libre para mí: "Plan", y si ya existe "Plan (copia)", "Plan (copia 2)"… (con plainFirst, primero sin sufijo) */
async function freeName(userId: string, base: string, word: string, plainFirst = false): Promise<string> {
  if (plainFirst && !(await trainingRepository.nameTaken(userId, base, null))) return base;
  for (let n = 1; ; n++) {
    const suffix = !word ? ` (${n + 1})` : n === 1 ? ` (${word})` : ` (${word} ${n})`;
    const name = base.slice(0, 60 - suffix.length) + suffix;
    if (!(await trainingRepository.nameTaken(userId, name, null))) return name;
  }
}

/** El mismo contenido con ids nuevos de rutinas y ejercicios (los días apuntan a las rutinas nuevas) */
function withNewIds(plan: Pick<PlanInput, 'place' | 'warmup' | 'routines' | 'days'>) {
  const ids = new Map(plan.routines.map((r) => [r.id, randomUUID()]));
  return {
    place: plan.place,
    warmup: plan.warmup,
    routines: plan.routines.map((r) => ({ ...r, id: ids.get(r.id)!, items: r.items.map((i) => ({ ...i, id: randomUUID() })) })),
    days: Object.fromEntries(WEEKDAYS.map((d) => [d, plan.days[d] ? ids.get(plan.days[d]!)! : null])) as Record<Weekday, string | null>,
  };
}

async function own(userId: string, id: string) {
  const row = await trainingRepository.plan(userId, id);
  if (!row) throw notFound('TRAINING_PLAN_NOT_FOUND');
  return row;
}

export const trainingService = {
  /** Mis planes (el activo primero), el día de hoy y los mínimos por grupo */
  async list(userId: string) {
    const { timezone } = await userInfo(userId);
    const today = todayIn(timezone);
    const rows = await trainingRepository.plans(userId);
    const contents = await trainingRepository.contents(rows.map((r) => r.id));
    return {
      today,
      plans: rows.map((r) => toView(r, contents.get(r.id)!, today)),
      minimums: await this.minimums(userId),
    };
  },

  async get(userId: string, id: string) {
    const row = await own(userId, id);
    const today = todayIn((await userInfo(userId)).timezone);
    return toView(row, (await trainingRepository.contents([id])).get(id)!, today);
  },

  async create(
    userId: string,
    input: PlanInput & { id?: string },
    extra: { program?: string; rampStart?: string | null; activate?: boolean } = {},
  ) {
    const { id = randomUUID(), ...data } = input;
    // Reenviar la misma creación no duplica
    if (await trainingRepository.plan(userId, id)) return this.get(userId, id);
    if ((await trainingRepository.count(userId)) >= MAX_PLANS) throw conflict('TRAINING_PLAN_LIMIT');
    if (await trainingRepository.nameTaken(userId, data.name, null)) throw fieldError({ name: 'TRAINING_NAME_TAKEN' });
    await check(userId, data, null);
    if (
      await trainingRepository.idsElsewhere(
        id,
        data.routines.map((r) => r.id),
        data.routines.flatMap((r) => r.items.map((i) => i.id)),
      )
    ) {
      throw badRequest('TRAINING_ID_TAKEN');
    }
    const first = (await trainingRepository.count(userId)) === 0;
    await withTransaction(async (client) => {
      if (!(await trainingRepository.create(client, userId, id, data))) throw conflict('TRAINING_ID_TAKEN');
      await trainingRepository.replaceContent(client, id, data);
      if (extra.program) await trainingRepository.setProgram(client, id, extra.program, extra.rampStart ?? null);
      // El primer plan queda activo (y el de un programa, siempre)
      if (first || extra.activate) await trainingRepository.activate(client, userId, id);
    });
    if (first || extra.activate) trainingCalendar.schedule(userId);
    return this.get(userId, id);
  },

  async update(userId: string, id: string, data: PlanInput) {
    const row = await own(userId, id);
    if (await trainingRepository.nameTaken(userId, data.name, id)) throw fieldError({ name: 'TRAINING_NAME_TAKEN' });
    await check(userId, data, (await trainingRepository.contents([id])).get(id)!);
    if (
      await trainingRepository.idsElsewhere(
        id,
        data.routines.map((r) => r.id),
        data.routines.flatMap((r) => r.items.map((i) => i.id)),
      )
    ) {
      throw badRequest('TRAINING_ID_TAKEN');
    }
    await withTransaction(async (client) => {
      await trainingRepository.updateHeader(client, id, data);
      await trainingRepository.replaceContent(client, id, data);
    });
    if (row.active) trainingCalendar.schedule(userId);
    return this.get(userId, id);
  },

  async remove(userId: string, id: string) {
    const row = await own(userId, id);
    await trainingRepository.remove(id);
    if (row.active) trainingCalendar.schedule(userId);
  },

  async activate(userId: string, id: string) {
    await own(userId, id);
    await withTransaction((client) => trainingRepository.activate(client, userId, id));
    trainingCalendar.schedule(userId);
    return this.get(userId, id);
  },

  /** Copia para mí con nombre libre: "Plan (copia)", "Plan (copia 2)"… e ids nuevos */
  async duplicate(userId: string, id: string) {
    const plan = await this.get(userId, id);
    const { locale } = await userInfo(userId);
    const word = locale === 'en' ? 'copy' : 'copia';
    return this.create(userId, { ...withNewIds(plan), name: await freeName(userId, plan.name, word), shared: false });
  },

  /** Planes que comparten las personas de mis grupos (con su contenido, para verlos antes de copiar) */
  async shared(userId: string) {
    const today = todayIn((await userInfo(userId)).timezone);
    const rows = await trainingRepository.sharedWithMe(userId);
    const contents = await trainingRepository.contents(rows.map((r) => r.id));
    return rows.map((r) => ({
      ...toView(r, contents.get(r.id)!, today),
      active: false,
      deloadUntil: null,
      rampStart: null,
      owner: { id: r.owner_id, nickname: r.owner_nickname },
    }));
  },

  /**
   * Copia a mis planes uno que comparte alguien de mis grupos: "Plan (de Ana)". Los ejercicios propios de esa persona
   * que no comparte se quitan (no los puedo ver) y se informa cuántos.
   */
  async copy(userId: string, id: string) {
    const row = await trainingRepository.findShared(userId, id);
    if (!row) throw notFound('TRAINING_PLAN_NOT_FOUND');
    const content = (await trainingRepository.contents([id])).get(id)!;
    const visible = new Set((await exercisesRepository.visible(userId)).map((e) => e.id));
    let skipped = 0;
    const routines = content.routines.map((r) => ({
      ...r,
      items: r.items.filter((i) => {
        const ok = i.source !== 'custom' || visible.has(i.exerciseId);
        if (!ok) skipped++;
        return ok;
      }),
    }));
    const { locale } = await userInfo(userId);
    const word = locale === 'en' ? `from ${row.owner_nickname}` : `de ${row.owner_nickname}`;
    const days = Object.fromEntries(WEEKDAYS.map((d) => [d, content.days[d] ?? null])) as Record<Weekday, string | null>;
    const plan = await this.create(userId, {
      ...withNewIds({ place: row.place, warmup: row.warmup, routines, days }),
      name: await freeName(userId, row.name, word),
      shared: false,
    });
    return { plan, skipped };
  },

  /**
   * Programa para empezar: crea el plan (activo) con los ejercicios del lugar y el rango de repeticiones del objetivo.
   * Con adjustCalories, el objetivo cambia también las calorías del perfil (no en modo hábitos).
   * "Ganar peso sucio" no está disponible en modo hábitos.
   */
  async applyProgram(userId: string, input: { id?: string; program: ProgramId; place: Place; goal: ProgramGoal; adjustCalories: boolean }) {
    if (input.id && (await trainingRepository.plan(userId, input.id))) return { plan: await this.get(userId, input.id), profile: null };
    const habits = await fitnessService.habits(userId);
    if (habits && input.goal === 'gain_dirty') throw forbidden('TRAINING_GOAL_NOT_ALLOWED', { reason: habits });
    const { locale, timezone } = await userInfo(userId);
    const built = buildProgram(input.program, input.place, input.goal, locale as 'es' | 'en', randomUUID);
    const plan = await this.create(
      userId,
      {
        id: input.id,
        name: await freeName(userId, built.name, '', true),
        place: input.place,
        warmup: true,
        shared: false,
        routines: built.routines,
        days: built.days,
      },
      { program: input.program, rampStart: built.ramp ? todayIn(timezone) : null, activate: true },
    );
    const profile =
      input.adjustCalories && input.goal !== 'keep'
        ? await fitnessService.applyProgramGoal(userId, GOAL_CALORIES[input.goal].goal, GOAL_CALORIES[input.goal].adjustPct)
        : null;
    return { plan, profile };
  },

  /** Recordatorios en Google Calendar y si la cuenta tiene Google conectado */
  async settings(userId: string) {
    const s = await trainingRepository.settings(userId);
    const google = await calendarService.status(userId);
    return { calendar: s.calendar, reminderHour: s.reminder_hour, google: { available: google.available, connected: google.connected } };
  },

  async setSettings(userId: string, input: { calendar: boolean; reminderHour: number }) {
    await trainingRepository.setSettings(userId, { calendar: input.calendar, reminder_hour: input.reminderHour });
    trainingCalendar.schedule(userId);
    return this.settings(userId);
  },

  /** Acepta la sugerencia de subir peso (o repeticiones sin peso, o segundos por tiempo) en un ejercicio del plan */
  async progress(
    userId: string,
    id: string,
    itemId: string,
    input: { weightKg?: number; repsMin?: number; repsMax?: number | null; seconds?: number },
  ) {
    const row = await own(userId, id);
    if (!(await trainingRepository.progressItem(id, itemId, input))) throw notFound('TRAINING_ITEM_NOT_FOUND');
    if (row.active) trainingCalendar.schedule(userId);
    return this.get(userId, id);
  },

  /** Semana de descarga: hoy y los 6 días siguientes (en la zona horaria de la persona), o terminarla */
  async deload(userId: string, id: string, on: boolean) {
    await own(userId, id);
    const today = todayIn((await userInfo(userId)).timezone);
    await trainingRepository.setDeload(id, on ? addDays(today, 6) : null);
    return this.get(userId, id);
  },

  /** Mínimo de series por semana de los 15 grupos (los de la persona o los de la app) */
  async minimums(userId: string): Promise<Record<string, number>> {
    const mine = await trainingRepository.minimums(userId);
    return Object.fromEntries(MUSCLES.map((m) => [m, mine[m] ?? defaultMinimum(m)]));
  },

  async setMinimums(userId: string, values: Partial<Record<string, number>>) {
    const next = { ...(await this.minimums(userId)), ...values };
    const changed = Object.fromEntries(Object.entries(next).filter(([m, n]) => n !== defaultMinimum(m))) as Record<string, number>;
    await withTransaction((client) => trainingRepository.setMinimums(client, userId, changed));
    return this.minimums(userId);
  },
};
