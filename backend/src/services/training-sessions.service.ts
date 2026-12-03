import { withTransaction } from '../config/database.js';
import { DRAWN_EXERCISES } from '../lib/drawn-exercises.js';
import { badRequest, conflict, notFound } from '../lib/http-error.js';
import { LIBRARY_EXERCISES } from '../lib/library-exercises.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import { bestOf, e1rm, sessionKcal, setRecord, type RecordKind } from '../lib/training.js';
import { exercisesRepository } from '../repositories/exercises.repository.js';
import {
  trainingSessionsRepository as repo,
  type SessionData,
  type SessionRow,
  type SessionSummaryRow,
} from '../repositories/training-sessions.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { fitnessService } from './fitness.service.js';
import { trainingCalendar } from './training-calendar.service.js';

const DRAWN_IDS = new Set(DRAWN_EXERCISES.map((e) => e.id));
const LIBRARY_IDS = new Set(LIBRARY_EXERCISES.map((e) => e.id));
/** Historial por defecto: los últimos 90 días */
const DEFAULT_DAYS = 90;

async function today(userId: string): Promise<string> {
  return todayIn((await usersRepository.findById(userId))?.timezone ?? 'UTC');
}

const key = (e: { source: string; exerciseId: string }) => `${e.source}:${e.exerciseId}`;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

const header = (r: SessionRow) => ({
  id: r.id,
  planId: r.plan_id,
  routineId: r.routine_id,
  routineName: r.routine_name,
  date: r.date,
  startedAt: iso(r.started_at),
  endedAt: iso(r.ended_at),
  status: r.status,
  loggedLater: r.logged_later,
  factor: r.factor,
  kcal: r.kcal,
});

const summary = (r: SessionSummaryRow) => ({
  ...header(r),
  exercises: r.exercises,
  setsDone: r.sets_done,
  setsTotal: r.sets_total,
  volumeKg: Math.round(r.volume_kg * 10) / 10,
  cardioMinutes: r.cardio_minutes,
});

async function own(userId: string, id: string): Promise<SessionRow> {
  const row = await repo.find(id);
  if (!row || row.owner_id !== userId) throw notFound('TRAINING_SESSION_NOT_FOUND');
  return row;
}

export const trainingSessionsService = {
  /** Historial entre dos fechas (por defecto, los últimos 90 días) */
  async list(userId: string, range: { from?: string; to?: string }) {
    const t = await today(userId);
    const to = range.to ?? t;
    const from = range.from ?? addDays(to, -DEFAULT_DAYS);
    return { today: t, from, to, sessions: (await repo.list(userId, from, to)).map(summary) };
  },

  /** La sesión con sus récords: series que superaron las mejores marcas de las sesiones anteriores */
  async get(userId: string, id: string) {
    const row = await own(userId, id);
    const exercises = await repo.exercises(id);
    const bests = await repo.bests(userId, exercises.map(key), {
      before: { date: row.date, at: row.started_at ?? row.created_at },
    });
    const records: { exerciseId: string; setId: string; kind: RecordKind; value: number }[] = [];
    for (const e of exercises) {
      let best = bests.get(key(e)) ?? null;
      for (const set of e.sets) {
        const kind = setRecord(set, best);
        if (kind)
          records.push({
            exerciseId: e.id,
            setId: set.id,
            kind,
            value: kind === 'e1rm' ? e1rm(set.weightKg, set.reps)! : kind === 'weight' ? set.weightKg! : set.reps!,
          });
        if (best) best = bestOf([set], best);
      }
    }
    return { ...header(row), exercises, records };
  },

  /**
   * Guarda la sesión completa (crear o reemplazar). Pensado para la cola sin conexión: reenviar la misma
   * sesión no la duplica. La fecha puede ir hasta un día adelante (otra zona horaria en el dispositivo).
   */
  async save(userId: string, id: string, data: SessionData) {
    const row = await repo.find(id);
    if (row && row.owner_id !== userId) throw conflict('TRAINING_ID_TAKEN');
    if (data.date > addDays(await today(userId), 1)) throw badRequest('VALIDATION', { fields: { date: 'TRAINING_DATE_FUTURE' } });

    // Ejercicios: dibujados y de biblioteca que existan; propios visibles o ya presentes en esta sesión
    const known = new Set(row ? (await repo.exercises(id)).filter((e) => e.source === 'custom').map((e) => e.exerciseId) : []);
    const visible = new Set((await exercisesRepository.visible(userId)).map((e) => e.id));
    const fields: Record<string, string> = {};
    data.exercises.forEach((e, n) => {
      const ok =
        e.source === 'drawn'
          ? DRAWN_IDS.has(e.exerciseId)
          : e.source === 'library'
            ? LIBRARY_IDS.has(e.exerciseId)
            : visible.has(e.exerciseId) || known.has(e.exerciseId);
      if (!ok) fields[`exercises.${n}.exerciseId`] = 'TRAINING_EXERCISE_INVALID';
    });
    if (Object.keys(fields).length) throw badRequest('VALIDATION', { fields });
    if (
      await repo.idsElsewhere(
        id,
        data.exercises.map((e) => e.id),
        data.exercises.flatMap((e) => e.sets.map((s) => s.id)),
      )
    ) {
      throw conflict('TRAINING_ID_TAKEN');
    }
    const weight = await fitnessService.currentWeightKg(userId);
    const minutes = data.startedAt && data.endedAt ? (Date.parse(data.endedAt) - Date.parse(data.startedAt)) / 60_000 : null;
    const kcal = weight ? Math.min(5000, sessionKcal(data.exercises, minutes, weight)) : null;
    await withTransaction((client) => repo.save(client, userId, id, data, kcal));
    // Primera vez que llega (no al editarla): ✓ en el evento de Google de ese día
    if (!row && data.planId) trainingCalendar.markDone(userId, data.date);
    return this.get(userId, id);
  },

  async remove(userId: string, id: string) {
    await own(userId, id);
    await repo.remove(id);
  },

  /** La última vez de cada ejercicio (sin contar la sesión que se está editando) */
  async last(userId: string, keys: string[], except: string | null) {
    const parsed = keys
      .map((k) => k.split(':'))
      .filter((p): p is [string, string] => p.length === 2 && !!p[0] && !!p[1])
      .map(([source, id]) => ({ source, id }));
    const [rows, bests] = await Promise.all([
      repo.last(userId, parsed.slice(0, 40), except),
      repo.bests(
        userId,
        parsed.slice(0, 40).map((p) => `${p.source}:${p.id}`),
        { except },
      ),
    ]);
    return Object.fromEntries(
      rows.map((r) => {
        const k = `${r.source}:${r.exerciseId}`;
        return [k, { date: r.date, sets: r.sets, best: bests.get(k) ?? null }];
      }),
    );
  },

  /** La semana de hoy (lunes a domingo): sesiones y series hechas por ejercicio, para compararla con el plan */
  async week(userId: string) {
    const t = await today(userId);
    const d = new Date(`${t}T12:00:00Z`).getUTCDay();
    const from = addDays(t, -((d + 6) % 7));
    const to = addDays(from, 6);
    const [sessions, sets] = await Promise.all([repo.list(userId, from, to), repo.doneSets(userId, from, to)]);
    return { today: t, from, to, sessions: sessions.map(summary), sets };
  },

  async notes(userId: string) {
    return Object.fromEntries((await repo.notes(userId)).map((n) => [`${n.source}:${n.exerciseId}`, n.note]));
  },

  async setNote(userId: string, input: { source: string; exerciseId: string; note: string | null }) {
    await repo.setNote(userId, input.source, input.exerciseId, input.note);
    return this.notes(userId);
  },
};
