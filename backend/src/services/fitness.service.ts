import { randomUUID } from 'node:crypto';
import { withTransaction } from '../config/database.js';
import { ageOn, fitnessPlan, navyBodyFat, plusDays, weightTrend, weighReminder, type FitnessPlan } from '../lib/fitness.js';
import { badRequest, conflict, notFound } from '../lib/http-error.js';
import { todayIn } from '../lib/recurrence.js';
import {
  fitnessRepository,
  type FitnessProfileRow,
  type MeasurementData,
  type MeasurementRow,
  type PersonRow,
  type ProfileData,
} from '../repositories/fitness.repository.js';
import { usersRepository } from '../repositories/users.repository.js';

/** Edad mínima y modo hábitos: menores de 18 o supervisados en algún grupo */
const ADULT_AGE = 18;
const MIN_AGE = 5;

export type ProfileInput = Omit<ProfileData, 'goalStartedOn'> & { viewers: string[]; weightKg?: number | null };
export type MeasurementInput = Partial<MeasurementData> & { id?: string; date: string };

const hourIn = (timeZone: string, now = new Date()) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now));

async function timezoneOf(userId: string): Promise<string> {
  return (await usersRepository.findById(userId))?.timezone ?? 'UTC';
}

const toProfile = (p: FitnessProfileRow) => ({
  sex: p.sex,
  birthDate: p.birth_date,
  heightCm: p.height_cm,
  activity: p.activity,
  units: p.units,
  goal: p.goal,
  targetWeightKg: p.target_weight_kg,
  targetDate: p.target_date,
  adjustPct: p.adjust_pct,
  goalStartedOn: p.goal_started_on,
  shareMode: p.share_mode,
  shareNumbers: p.share_numbers,
  addTrainingKcal: p.add_training_kcal,
  weighEveryDays: p.weigh_every_days,
  weighWeekday: p.weigh_weekday,
  weighHour: p.weigh_hour,
});

const toPerson = (p: PersonRow) => ({
  id: p.id,
  nickname: p.nickname,
  firstName: p.first_name,
  avatarUrl: p.avatar_url,
  avatarPreset: p.avatar_preset,
});

/** Medidas con la tendencia del peso y el % de grasa estimado de cada día (si tiene las medidas) */
function toMeasurements(rows: MeasurementRow[], profile: FitnessProfileRow | null) {
  const trend = weightTrend(rows.filter((r) => r.weight_kg != null).map((r) => ({ date: r.date, weightKg: r.weight_kg! })));
  let i = 0;
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    weightKg: r.weight_kg,
    trendKg: r.weight_kg != null ? trend[i++]! : null,
    bodyFatPct: r.body_fat_pct,
    estimatedFatPct: profile ? navyBodyFat(profile.sex, profile.height_cm, r.waist_cm, r.neck_cm, r.hip_cm) : null,
    waistCm: r.waist_cm,
    neckCm: r.neck_cm,
    hipCm: r.hip_cm,
    armCm: r.arm_cm,
    thighCm: r.thigh_cm,
    note: r.note,
  }));
}

function planOf(profile: FitnessProfileRow, rows: MeasurementRow[], today: string, habits: boolean): FitnessPlan {
  return fitnessPlan(
    {
      sex: profile.sex,
      birthDate: profile.birth_date,
      heightCm: profile.height_cm,
      activity: profile.activity,
      goal: profile.goal,
      targetWeightKg: profile.target_weight_kg,
      targetDate: profile.target_date,
      adjustPct: profile.adjust_pct,
      goalStartedOn: profile.goal_started_on,
    },
    rows.map((r) => ({ date: r.date, weightKg: r.weight_kg, bodyFatPct: r.body_fat_pct, waistCm: r.waist_cm, neckCm: r.neck_cm, hipCm: r.hip_cm })),
    today,
    habits,
  );
}

/** Modo hábitos: supervisado en algún grupo o menor de edad (sin metas de calorías ni de peso) */
async function habitsReason(userId: string, birthDate: string | null, today: string): Promise<'supervised' | 'minor' | null> {
  if (await fitnessRepository.isSupervised(userId)) return 'supervised';
  if (birthDate && ageOn(birthDate, today) < ADULT_AGE) return 'minor';
  return null;
}

async function myMeasurement(userId: string, id: string): Promise<MeasurementRow> {
  const row = await fitnessRepository.findMeasurement(id);
  if (!row || row.user_id !== userId) throw notFound('FITNESS_MEASUREMENT_NOT_FOUND');
  return row;
}

function checkMeasurement(m: MeasurementData, today: string) {
  if (m.date > today) throw badRequest('FITNESS_DATE_FUTURE');
  const values = [m.weightKg, m.bodyFatPct, m.waistCm, m.neckCm, m.hipCm, m.armCm, m.thighCm];
  if (values.every((v) => v == null)) throw badRequest('FITNESS_MEASUREMENT_EMPTY');
}

const blankMeasurement = (date: string): MeasurementData => ({
  date,
  weightKg: null,
  bodyFatPct: null,
  waistCm: null,
  neckCm: null,
  hipCm: null,
  armCm: null,
  thighCm: null,
  note: null,
});

export const fitnessService = {
  /**
   * Objetivo de un programa de entrenamiento: cambia el objetivo y el ajuste de calorías del perfil.
   * No aplica sin perfil ni en modo hábitos. Si el objetivo cambia, la meta de peso anterior (de otra dirección) se quita
   * y el progreso empieza hoy.
   */
  async applyProgramGoal(userId: string, goal: 'lose' | 'gain', adjustPct: number) {
    const today = todayIn(await timezoneOf(userId));
    const profile = await fitnessRepository.findProfile(userId);
    if (!profile) return { applied: false as const, reason: 'no_profile' as const };
    if (await habitsReason(userId, profile.birth_date, today)) return { applied: false as const, reason: 'habits' as const };
    const changed = profile.goal !== goal;
    const clearTarget = changed && profile.target_weight_kg != null;
    await fitnessRepository.setGoal(userId, {
      goal,
      adjustPct,
      clearTarget,
      goalStartedOn: changed ? today : profile.goal_started_on,
    });
    return { applied: true as const, goal, adjustPct, targetCleared: clearTarget };
  },

  /** Peso de hoy (la tendencia de los pesajes) o null sin pesajes: para las calorías del entrenamiento */
  async currentWeightKg(userId: string): Promise<number | null> {
    const weights = (await fitnessRepository.measurements(userId)).filter((r) => r.weight_kg != null);
    return weightTrend(weights.map((r) => ({ date: r.date, weightKg: r.weight_kg! }))).at(-1) ?? null;
  },

  /** Modo hábitos (supervisado o menor): null si no aplica */
  async habits(userId: string) {
    const profile = await fitnessRepository.findProfile(userId);
    return habitsReason(userId, profile?.birth_date ?? null, todayIn(await timezoneOf(userId)));
  },

  /** Lo que el registro de comidas necesita del perfil: hoy, modo hábitos, la meta del día, el peso y la opción de entrenamiento */
  async nutritionBase(userId: string) {
    const today = todayIn(await timezoneOf(userId));
    const [profile, rows] = await Promise.all([fitnessRepository.findProfile(userId), fitnessRepository.measurements(userId)]);
    const habits = (await habitsReason(userId, profile?.birth_date ?? null, today)) !== null;
    const plan = profile ? planOf(profile, rows, today, habits) : null;
    const t = plan?.energy?.target ?? null;
    return {
      today,
      habits,
      target: t ? { kcal: t.kcal, protein: t.proteinG, carbs: t.carbsG, fat: t.fatG } : null,
      weightKg: await this.currentWeightKg(userId),
      addTrainingKcal: !!profile?.add_training_kcal,
    };
  },

  /** Mi perfil físico con sus medidas, cálculos, recordatorio de pesaje y a quién se lo puedo compartir */
  async me(userId: string) {
    const timezone = await timezoneOf(userId);
    const today = todayIn(timezone);
    const [profile, rows, contacts, viewers] = await Promise.all([
      fitnessRepository.findProfile(userId),
      fitnessRepository.measurements(userId),
      fitnessRepository.contacts(userId),
      fitnessRepository.viewers(userId),
    ]);
    const habits = await habitsReason(userId, profile?.birth_date ?? null, today);
    const plan = profile ? planOf(profile, rows, today, habits !== null) : null;
    return {
      today,
      profile: profile ? { ...toProfile(profile), viewers } : null,
      habits,
      plan,
      weigh: profile
        ? weighReminder(
            { everyDays: profile.weigh_every_days, weekday: profile.weigh_weekday, hour: profile.weigh_hour },
            plan?.lastWeighIn ?? null,
            today,
            hourIn(timezone),
          )
        : null,
      measurements: toMeasurements(rows, profile),
      contacts: contacts.map(toPerson),
    };
  },

  async saveProfile(userId: string, input: ProfileInput) {
    const today = todayIn(await timezoneOf(userId));
    const age = ageOn(input.birthDate, today);
    if (input.birthDate > today || age < MIN_AGE || age > 120) throw badRequest('FITNESS_BIRTH_INVALID');

    const habits = await habitsReason(userId, input.birthDate, today);
    const withTarget = input.goal === 'lose' || input.goal === 'gain';
    const data: ProfileData = {
      ...input,
      targetWeightKg: withTarget ? (input.targetWeightKg ?? null) : null,
      targetDate: withTarget && input.targetWeightKg != null ? (input.targetDate ?? null) : null,
      goalStartedOn: today,
    };
    if (habits && (data.goal !== 'maintain' || data.targetWeightKg != null || data.adjustPct != null)) {
      throw badRequest('FITNESS_HABITS_ONLY', { reason: habits });
    }
    if (data.targetDate && data.targetDate <= today) throw badRequest('FITNESS_TARGET_DATE_PAST');

    // La meta debe ir en la dirección del objetivo (contra el peso de hoy, si viene, o la tendencia actual)
    const rows = await fitnessRepository.measurements(userId);
    const weights = rows.filter((r) => r.weight_kg != null);
    const current = input.weightKg ?? weightTrend(weights.map((r) => ({ date: r.date, weightKg: r.weight_kg! }))).at(-1);
    if (data.targetWeightKg != null && current != null) {
      if (data.goal === 'lose' && data.targetWeightKg >= current) throw badRequest('FITNESS_TARGET_DIRECTION', { goal: 'lose' });
      if (data.goal === 'gain' && data.targetWeightKg <= current) throw badRequest('FITNESS_TARGET_DIRECTION', { goal: 'gain' });
    }

    // Con quién compartir: solo personas de mis grupos
    const contacts = new Set((await fitnessRepository.contacts(userId)).map((c) => c.id));
    const viewers = data.shareMode === 'members' ? [...new Set(input.viewers)] : [];
    if (viewers.some((v) => !contacts.has(v))) throw badRequest('FITNESS_VIEWER_INVALID');
    if (data.shareMode === 'members' && viewers.length === 0) throw badRequest('FITNESS_VIEWERS_REQUIRED');

    const before = await fitnessRepository.findProfile(userId);
    // El progreso vuelve a empezar solo si cambia el objetivo o el peso meta
    if (before && before.goal === data.goal && before.target_weight_kg === data.targetWeightKg) data.goalStartedOn = before.goal_started_on;

    await withTransaction(async (conn) => {
      await fitnessRepository.upsertProfile(userId, data, conn);
      await fitnessRepository.setViewers(userId, viewers, conn);
    });
    // El peso de hoy (primer pesaje del formulario): se suma a la medida de hoy o la crea
    if (input.weightKg != null) {
      const todayRow = rows.find((r) => r.date === today);
      if (todayRow) await fitnessRepository.updateMeasurement(todayRow.id, { ...rowToData(todayRow), weightKg: input.weightKg });
      else await fitnessRepository.createMeasurement(userId, randomUUID(), { ...blankMeasurement(today), weightKg: input.weightKg });
    }
    return this.me(userId);
  },

  async addMeasurement(userId: string, input: MeasurementInput) {
    if (!(await fitnessRepository.findProfile(userId))) throw badRequest('FITNESS_PROFILE_REQUIRED');
    const data = { ...blankMeasurement(input.date), ...input };
    checkMeasurement(data, todayIn(await timezoneOf(userId)));
    const id = input.id ?? randomUUID();
    const created = await fitnessRepository.createMeasurement(userId, id, data);
    if (!created) {
      // Reenviar la misma creación no duplica ni falla
      const same = await fitnessRepository.findMeasurement(id);
      if (!same || same.user_id !== userId) throw conflict('FITNESS_DATE_TAKEN');
    }
    return this.me(userId);
  },

  async updateMeasurement(userId: string, id: string, input: Partial<MeasurementData>) {
    const row = await myMeasurement(userId, id);
    const data = { ...rowToData(row), ...input };
    checkMeasurement(data, todayIn(await timezoneOf(userId)));
    try {
      await fitnessRepository.updateMeasurement(id, data);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw conflict('FITNESS_DATE_TAKEN');
      throw err;
    }
    return this.me(userId);
  },

  async deleteMeasurement(userId: string, id: string) {
    await myMeasurement(userId, id);
    await fitnessRepository.deleteMeasurement(id);
    return this.me(userId);
  },

  /** Personas que me comparten su perfil (o supervisados de grupos donde soy líder), con lo básico de cada una */
  async people(viewerId: string) {
    const people = await fitnessRepository.visibleTo(viewerId);
    return Promise.all(people.map(async (p) => ({ ...toPerson(p), level: p.level, ...(await sharedSummary(p.id, p.timezone)) })));
  },

  /** El perfil de otra persona según lo que me comparte: progreso en % o también las cifras */
  async person(viewerId: string, ownerId: string) {
    const person = (await fitnessRepository.visibleTo(viewerId)).find((p) => p.id === ownerId);
    if (!person) throw notFound('FITNESS_PERSON_NOT_FOUND');
    const today = todayIn(person.timezone);
    const profile = (await fitnessRepository.findProfile(ownerId))!;
    const rows = await fitnessRepository.measurements(ownerId);
    const habits = await habitsReason(ownerId, profile.birth_date, today);
    const plan = planOf(profile, rows, today, habits !== null);
    const base = { person: { ...toPerson(person), level: person.level }, habits, ...(await sharedSummary(ownerId, person.timezone)) };
    if (person.level !== 'numbers') return base;
    return {
      ...base,
      units: profile.units,
      heightCm: profile.height_cm,
      plan: { ...plan, energy: null, age: undefined },
      measurements: toMeasurements(rows, profile),
    };
  },
};

function rowToData(r: MeasurementRow): MeasurementData {
  return {
    date: r.date,
    weightKg: r.weight_kg,
    bodyFatPct: r.body_fat_pct,
    waistCm: r.waist_cm,
    neckCm: r.neck_cm,
    hipCm: r.hip_cm,
    armCm: r.arm_cm,
    thighCm: r.thigh_cm,
    note: r.note,
  };
}

/** Lo que ve cualquiera a quien le comparto (sin cifras): objetivo, % de avance, hacia dónde va y último pesaje */
async function sharedSummary(ownerId: string, timezone: string) {
  const today = todayIn(timezone);
  const profile = (await fitnessRepository.findProfile(ownerId))!;
  const rows = await fitnessRepository.measurements(ownerId);
  const habits = await habitsReason(ownerId, profile.birth_date, today);
  const plan = planOf(profile, rows, today, habits !== null);
  const weights = rows.filter((r) => r.weight_kg != null);
  const trend = weightTrend(weights.map((r) => ({ date: r.date, weightKg: r.weight_kg! })));
  // Dirección de las últimas 4 semanas (tendencia): baja, sube o estable (±0,3 kg)
  const recentIdx = weights.findIndex((w) => w.date >= plusDays(today, -28));
  const change = recentIdx >= 0 && trend.length ? trend.at(-1)! - (trend[Math.max(0, recentIdx - 1)] ?? trend.at(-1)!) : 0;
  return {
    goal: profile.goal,
    progress: plan.progress ? { pct: plan.progress.pct, reached: plan.progress.reached } : null,
    direction: Math.abs(change) < 0.3 ? ('steady' as const) : change < 0 ? ('down' as const) : ('up' as const),
    lastWeighIn: plan.lastWeighIn,
  };
}
