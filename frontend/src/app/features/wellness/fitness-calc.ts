/**
 * Copia de backend/src/lib/fitness.ts (calorías, macros, % de grasa estimado, tendencia, progreso)
 * para la vista previa del formulario del perfil sin ir al servidor. Si cambia una, cambiar la otra.
 */

export type Sex = 'male' | 'female';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Goal = 'lose' | 'maintain' | 'gain' | 'recomp';

export const ACTIVITIES = ['sedentary', 'light', 'moderate', 'active', 'very_active'] as const;
export const GOALS = ['lose', 'maintain', 'gain', 'recomp'] as const;

/** Factor de actividad sobre el metabolismo basal */
export const ACTIVITY_FACTORS: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/** Ajuste de calorías por defecto de cada objetivo (% sobre el mantenimiento) */
export const GOAL_ADJUST: Record<Goal, number> = { lose: -20, maintain: 0, gain: 10, recomp: -10 };

/** Proteína por kg de peso de referencia */
export const PROTEIN_PER_KG: Record<Goal, number> = {
  lose: 2,
  maintain: 1.6,
  gain: 1.8,
  recomp: 2.2,
};

/** Grasa: % de las calorías del día */
export const FAT_SHARE = 0.25;

/** Energía aproximada de 1 kg de peso corporal */
export const KCAL_PER_KG = 7700;

/** Piso de calorías: por debajo no se recomienda sin supervisión médica */
export const KCAL_FLOOR: Record<Sex, number> = { male: 1500, female: 1200 };

/** Ritmo máximo recomendado: % del peso por semana */
export const MAX_WEEKLY_PCT = 1;

/** Suavizado de la tendencia: cuánto pesa un día nuevo (media móvil exponencial por días) */
const TREND_DAILY = 0.1;

const DAY = 86_400_000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (time: number) => new Date(time).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((toTime(to) - toTime(from)) / DAY);
export const plusDays = (iso: string, days: number) => toIso(toTime(iso) + days * DAY);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Edad cumplida en una fecha (AAAA-MM-DD) */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/**
 * % de grasa estimado con medidas de cinta (método de la Marina de EE. UU., en cm).
 * Hombres: cintura y cuello; mujeres: además cadera. null si faltan medidas o no tienen sentido.
 */
export function navyBodyFat(
  sex: Sex,
  heightCm: number,
  waistCm?: number | null,
  neckCm?: number | null,
  hipCm?: number | null,
): number | null {
  if (!waistCm || !neckCm || !heightCm) return null;
  let pct: number;
  if (sex === 'male') {
    if (waistCm <= neckCm) return null;
    pct =
      495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) -
      450;
  } else {
    if (!hipCm || waistCm + hipCm <= neckCm) return null;
    pct =
      495 /
        (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) -
      450;
  }
  return pct >= 2 && pct <= 70 ? r1(pct) : null;
}

/** Metabolismo basal: Mifflin-St Jeor; con % de grasa, Katch-McArdle (usa la masa magra) */
export function basalKcal(
  sex: Sex,
  weightKg: number,
  heightCm: number,
  age: number,
  bodyFatPct?: number | null,
) {
  if (bodyFatPct) {
    const lean = weightKg * (1 - bodyFatPct / 100);
    return { kcal: Math.round(370 + 21.6 * lean), formula: 'katch' as const };
  }
  const kcal = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
  return { kcal: Math.round(kcal), formula: 'mifflin' as const };
}

export interface WeightPoint {
  date: string;
  weightKg: number;
}

/**
 * Tendencia del peso: media móvil exponencial que tiene en cuenta los días entre pesajes
 * (pesarse a diario o cada semana da una curva igual de suave). Devuelve un valor por punto.
 */
export function weightTrend(points: WeightPoint[]): number[] {
  const out: number[] = [];
  let prev: { date: string; trend: number } | null = null;
  for (const p of points) {
    if (!prev) {
      prev = { date: p.date, trend: p.weightKg };
    } else {
      const days = Math.max(1, daysBetween(prev.date, p.date));
      const alpha = 1 - (1 - TREND_DAILY) ** days;
      prev = { date: p.date, trend: prev.trend + alpha * (p.weightKg - prev.trend) };
    }
    out.push(r2(prev.trend));
  }
  return out;
}

export interface ProfileInput {
  sex: Sex;
  birthDate: string;
  heightCm: number;
  activity: Activity;
  goal: Goal;
  targetWeightKg: number | null;
  targetDate: string | null;
  adjustPct: number | null;
  goalStartedOn: string;
}

export interface MeasurementInput {
  date: string;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  neckCm?: number | null;
  hipCm?: number | null;
}

/**
 * Plan de energía y progreso del perfil con sus medidas (ordenadas por fecha).
 * habits = modo hábitos (menores o supervisados): sin metas de calorías ni de peso.
 */
export function fitnessPlan(
  profile: ProfileInput,
  measurements: MeasurementInput[],
  today: string,
  habits = false,
) {
  const age = ageOn(profile.birthDate, today);
  const weights = measurements.filter(
    (m): m is MeasurementInput & { weightKg: number } => m.weightKg != null,
  );
  const trend = weightTrend(weights.map((m) => ({ date: m.date, weightKg: m.weightKg })));
  const currentKg = trend.at(-1) ?? null;
  const lastWeight = weights.at(-1) ?? null;

  // % de grasa: el medido más reciente; si no, el estimado con las medidas más recientes (cada medida por separado)
  const latest = <K extends keyof MeasurementInput>(key: K) =>
    [...measurements].reverse().find((m) => m[key] != null)?.[key] ?? null;
  const measured = [...measurements].reverse().find((m) => m.bodyFatPct != null);
  const estimated = navyBodyFat(
    profile.sex,
    profile.heightCm,
    latest('waistCm') as number | null,
    latest('neckCm') as number | null,
    latest('hipCm') as number | null,
  );
  const bodyFat =
    measured?.bodyFatPct != null
      ? { pct: measured.bodyFatPct, source: 'measured' as const, date: measured.date }
      : estimated != null
        ? { pct: estimated, source: 'navy' as const, date: null }
        : null;

  const base = { age, currentKg, lastWeighIn: lastWeight?.date ?? null, bodyFat, habits };
  if (currentKg == null) return { ...base, energy: null, progress: null };

  const basal = basalKcal(profile.sex, currentKg, profile.heightCm, age, bodyFat?.pct);
  const maintenance = Math.round(basal.kcal * ACTIVITY_FACTORS[profile.activity]);
  if (habits)
    return {
      ...base,
      energy: { basal: basal.kcal, formula: basal.formula, maintenance, target: null },
      progress: null,
    };

  const goal = profile.goal;
  const hasTarget = (goal === 'lose' || goal === 'gain') && profile.targetWeightKg != null;
  const targetKg = hasTarget ? profile.targetWeightKg! : null;
  const maxWeekly = (currentKg * MAX_WEEKLY_PCT) / 100;

  // Cuánto cambiar por día: con fecha meta (válida) manda la fecha, con el ritmo seguro como tope; si no, el % elegido
  let source: 'date' | 'pct' = 'pct';
  let adjustPct = profile.adjustPct ?? GOAL_ADJUST[goal];
  let delta = (maintenance * adjustPct) / 100;
  let fast = false;
  let dateUnreachable = false;
  if (targetKg != null && profile.targetDate && profile.targetDate > today) {
    source = 'date';
    const weeks = daysBetween(today, profile.targetDate) / 7;
    let weekly = (targetKg - currentKg) / weeks;
    if (Math.abs(weekly) > maxWeekly) {
      weekly = Math.sign(weekly) * maxWeekly;
      dateUnreachable = true;
    }
    delta = (weekly * KCAL_PER_KG) / 7;
    adjustPct = Math.round((delta / maintenance) * 100);
  }
  if (goal === 'maintain') delta = 0;
  let kcal = Math.round(maintenance + delta);
  const floor = KCAL_FLOOR[profile.sex];
  const floored = kcal < floor;
  if (floored) kcal = floor;
  delta = kcal - maintenance;
  const weeklyKg = r2((delta * 7) / KCAL_PER_KG);
  if (source === 'pct' && Math.abs(weeklyKg) > maxWeekly + 0.005) fast = true;

  // Fecha estimada para llegar a la meta al ritmo de las calorías del plan
  let etaDate: string | null = null;
  if (
    targetKg != null &&
    weeklyKg !== 0 &&
    Math.sign(targetKg - currentKg) === Math.sign(weeklyKg)
  ) {
    etaDate = plusDays(today, Math.ceil(((targetKg - currentKg) / weeklyKg) * 7));
  }

  // Macros: proteína por kg (al perder grasa, del peso meta si es menor), grasa 25 % y el resto carbohidratos
  const refKg = goal === 'lose' && targetKg != null && targetKg < currentKg ? targetKg : currentKg;
  const proteinG = Math.round(refKg * PROTEIN_PER_KG[goal]);
  const fatG = Math.round((kcal * FAT_SHARE) / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));

  // Progreso: del peso (tendencia) del día en que empezó el objetivo a la meta
  let progress = null;
  if (targetKg != null) {
    let startIdx = weights.findIndex((w) => w.date >= profile.goalStartedOn);
    let before = -1;
    weights.forEach((w, i) => {
      if (w.date <= profile.goalStartedOn) before = i;
    });
    if (before >= 0) startIdx = before;
    const startKg = trend[startIdx] ?? currentKg;
    const span = targetKg - startKg;
    const done = currentKg - startKg;
    const reached = goal === 'lose' ? currentKg <= targetKg : currentKg >= targetKg;
    const pct = reached
      ? 100
      : span === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round((done / span) * 100)));
    progress = {
      startKg,
      targetKg,
      pct,
      remainingKg: reached ? 0 : r1(Math.abs(targetKg - currentKg)),
      reached,
    };
  }

  return {
    ...base,
    energy: {
      basal: basal.kcal,
      formula: basal.formula,
      maintenance,
      target: {
        kcal,
        adjustPct,
        source,
        weeklyKg,
        floored,
        floor,
        fast,
        dateUnreachable,
        etaDate,
        proteinG,
        fatG,
        carbsG,
      },
    },
    progress,
  };
}

export type FitnessPlan = ReturnType<typeof fitnessPlan>;

/**
 * Recordatorio de pesaje: próxima fecha y si ya toca.
 * weekday (0 = domingo) solo con cada 7 días: toca ese día de cada semana.
 */
export function weighReminder(
  rule: { everyDays: number; weekday: number | null; hour: number },
  lastWeighIn: string | null,
  today: string,
  hourNow: number,
): { next: string; due: boolean } {
  let next: string;
  if (rule.everyDays === 7 && rule.weekday != null) {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const lastSlot = plusDays(today, -((dow - rule.weekday + 7) % 7));
    next = lastWeighIn && lastWeighIn >= lastSlot ? plusDays(lastSlot, 7) : lastSlot;
  } else {
    next = lastWeighIn ? plusDays(lastWeighIn, rule.everyDays) : today;
  }
  const due = next < today || (next === today && hourNow >= rule.hour);
  return { next, due };
}
