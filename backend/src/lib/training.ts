/**
 * Plan de entrenamiento: volumen semanal por grupo muscular, aviso de desatendidos, descarga, calentamiento
 * y duración estimada. Funciones puras y sin importaciones.
 * Copia exacta en frontend/src/app/features/wellness/training/training-calc.ts (lo comprueba tests/training-calc.test.ts):
 * si cambia una, cambiar la otra.
 */

/** Días de la semana: 1 = lunes … 7 = domingo (ISO) */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type ExerciseSource = 'drawn' | 'custom' | 'library';
export type Place = 'home' | 'gym';

export interface PlanItem {
  id: string;
  kind: 'strength' | 'cardio';
  source: ExerciseSource;
  exerciseId: string;
  /** Fuerza */
  sets: number | null;
  repsMin: number | null;
  /** null = repeticiones fijas (repsMin) */
  repsMax: number | null;
  /** Por tiempo: segundos por serie, en lugar de repeticiones (plancha, sentadilla en pared…) */
  seconds: number | null;
  weightKg: number | null;
  restS: number | null;
  /** Cardio */
  minutes: number | null;
  distanceKm: number | null;
}

export interface PlanRoutine {
  id: string;
  name: string;
  items: PlanItem[];
}

export interface PlanShape {
  warmup: boolean;
  routines: PlanRoutine[];
  /** Rutina de cada día (id) o null = descanso */
  days: Record<Weekday, string | null>;
}

export interface ExerciseMuscles {
  primary: readonly string[];
  secondary: readonly string[];
}

/** Grupos grandes: mínimo de 10 series por semana; el resto, 6 */
export const LARGE_MUSCLES = ['chest', 'lats', 'shoulders', 'quads', 'hamstrings', 'glutes'];
export const LARGE_MIN = 10;
export const SMALL_MIN = 6;
/** Más de 2,5 veces el mínimo se marca como exceso */
export const EXCESS_FACTOR = 2.5;
export const DEFAULT_REST_S = 90;
/** Equipo que hay en casa (el gimnasio tiene todo) */
export const HOME_EQUIPMENT = ['bodyweight', 'dumbbell', 'band', 'bench', 'pullup_bar', 'kettlebell'];

export function defaultMinimum(muscle: string): number {
  return LARGE_MUSCLES.includes(muscle) ? LARGE_MIN : SMALL_MIN;
}

/** Series de la semana con un factor de volumen (redondeando, al menos 1) */
export function scaleSets(sets: number, factor: number): number {
  return factor >= 1 ? sets : Math.max(1, Math.round(sets * factor));
}

/** Semana de descarga: la mitad de las series (redondeando hacia arriba, al menos 1) */
export function deloadSets(sets: number): number {
  return scaleSets(sets, 0.5);
}

/** Recuperación: 60 % las semanas 1 y 2, 80 % la 3 y completo desde la 4 */
export const RAMP = [0.6, 0.6, 0.8];

/** Semana de la recuperación (0 = primera) o null si ya terminó o no hay */
export function rampWeek(rampStart: string | null, today: string): number | null {
  if (!rampStart) return null;
  const days = Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${rampStart}T12:00:00Z`)) / 86_400_000);
  const week = Math.max(0, Math.floor(days / 7));
  return week < RAMP.length ? week : null;
}

/** Factor de volumen de esta semana: la descarga manda sobre la recuperación */
export function weekFactor(plan: { deloadUntil: string | null; rampStart: string | null }, today: string): number {
  if (plan.deloadUntil && plan.deloadUntil >= today) return 0.5;
  const week = rampWeek(plan.rampStart, today);
  return week === null ? 1 : RAMP[week]!;
}

/**
 * Series por semana de cada grupo: cada día con rutina suma sus series de fuerza; el músculo principal cuenta 1
 * y el secundario 0,5. Los ejercicios que ya no existen (musclesOf → null) y el cardio no cuentan.
 */
export function weeklyVolume(
  plan: Pick<PlanShape, 'routines' | 'days'>,
  musclesOf: (item: PlanItem) => ExerciseMuscles | null,
  factor = 1,
): Record<string, number> {
  const byId = new Map(plan.routines.map((r) => [r.id, r]));
  const out: Record<string, number> = {};
  for (const day of WEEKDAYS) {
    const routine = byId.get(plan.days[day] ?? '');
    if (!routine) continue;
    for (const item of routine.items) {
      if (item.kind !== 'strength' || !item.sets) continue;
      const m = musclesOf(item);
      if (!m) continue;
      const sets = scaleSets(item.sets, factor);
      for (const p of m.primary) out[p] = (out[p] ?? 0) + sets;
      for (const s of m.secondary) if (!m.primary.includes(s)) out[s] = (out[s] ?? 0) + sets * 0.5;
    }
  }
  return out;
}

/** low = desatendido (gris), ok = bien (verde), high = exceso (rojo). Con mínimo 0 nunca es desatendido. */
export function volumeStatus(sets: number, minimum: number): 'low' | 'ok' | 'high' {
  if (minimum > 0 && sets < minimum) return 'low';
  if (minimum > 0 && sets > minimum * EXCESS_FACTOR) return 'high';
  return 'ok';
}

/** Calentamiento sugerido antes del primer ejercicio de fuerza: 2 series ligeras (% del peso de trabajo) */
export const WARMUP = [
  { reps: 10, pct: 40 },
  { reps: 5, pct: 60 },
] as const;

/** Peso de una serie de calentamiento, redondeado a 0,5 kg (null si el ejercicio no tiene peso) */
export function warmupWeight(weightKg: number | null, pct: number): number | null {
  if (!weightKg) return null;
  return Math.round(((weightKg * pct) / 100) * 2) / 2;
}

/**
 * Duración estimada en minutos, redondeada a 5 (mínimo 5). Por serie: 3 s por repetición (promedio del rango);
 * descanso entre series; 1 min para cambiar de ejercicio; el cardio, sus minutos; el calentamiento, 3 min.
 */
export function routineMinutes(routine: PlanRoutine, warmup: boolean, factor = 1): number {
  let seconds = 0;
  let strength = false;
  for (const item of routine.items) {
    if (item.kind === 'cardio') {
      seconds += (item.minutes ?? 0) * 60;
      continue;
    }
    const sets = item.sets ? scaleSets(item.sets, factor) : 0;
    if (!sets) continue;
    strength = true;
    const reps = item.repsMax ? (item.repsMin! + item.repsMax) / 2 : (item.repsMin ?? 10);
    seconds += sets * (item.seconds ?? reps * 3) + (sets - 1) * (item.restS ?? DEFAULT_REST_S);
  }
  seconds += Math.max(0, routine.items.length - 1) * 60;
  if (warmup && strength) seconds += 180;
  return Math.max(5, Math.round(seconds / 300) * 5);
}

// ---------- Registro: récords, subir peso y calorías ----------

/** Una serie registrada (lo mínimo para los cálculos) */
export interface LoggedSet {
  done: boolean;
  weightKg: number | null;
  reps: number | null;
  effort?: number | null;
  minutes?: number | null;
  /** Por tiempo: lo que se aguantó */
  seconds?: number | null;
}

/** Mejores marcas de un ejercicio: peso máximo, 1RM estimado, más repeticiones sin peso y más tiempo aguantado */
export interface Best {
  weightKg: number | null;
  e1rm: number | null;
  reps: number | null;
  seconds?: number | null;
}

/** 1RM estimado (Epley), redondeado a 0,5 kg. Solo de 1 a 12 repeticiones: más allá no es fiable. */
export function e1rm(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || !reps || reps > 12) return null;
  return reps === 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 2) / 2;
}

const max = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

/** Mejores marcas de unas series (solo las hechas) */
export function bestOf(sets: readonly LoggedSet[], start: Best = { weightKg: null, e1rm: null, reps: null, seconds: null }): Best {
  return sets
    .filter((s) => s.done && (s.reps || s.seconds))
    .reduce<Best>(
      (b, s) =>
        s.seconds
          ? { ...b, seconds: max(b.seconds ?? null, s.seconds) }
          : s.weightKg
            ? { ...b, weightKg: max(b.weightKg, s.weightKg), e1rm: max(b.e1rm, e1rm(s.weightKg, s.reps ?? null)) }
            : { ...b, reps: max(b.reps, s.reps ?? null) },
      start,
    );
}

export type RecordKind = 'weight' | 'e1rm' | 'reps' | 'seconds';

/**
 * Récord de una serie contra las mejores marcas anteriores (sin historial no hay récord: es la primera vez).
 * Si sube el peso máximo no se cuenta además el 1RM.
 */
export function setRecord(set: LoggedSet, before: Best | null): RecordKind | null {
  if (!before || !set.done) return null;
  // Por tiempo: más tiempo aguantado (con o sin peso)
  if (set.seconds) return before.seconds != null && set.seconds > before.seconds ? 'seconds' : null;
  if (!set.reps) return null;
  if (set.weightKg) {
    if (before.weightKg !== null && set.weightKg > before.weightKg) return 'weight';
    const est = e1rm(set.weightKg, set.reps);
    return est !== null && before.e1rm !== null && est > before.e1rm ? 'e1rm' : null;
  }
  return before.reps !== null && set.reps > before.reps ? 'reps' : null;
}

/** La marca de un récord: kilos, 1RM estimado, repeticiones o segundos */
export function recordValue(kind: RecordKind, set: LoggedSet): number {
  if (kind === 'e1rm') return e1rm(set.weightKg, set.reps ?? null)!;
  if (kind === 'weight') return set.weightKg!;
  return kind === 'seconds' ? set.seconds! : set.reps!;
}

/** Básicos de pierna: suben el doble (5 kg / 10 lb) */
export const LEG_BASICS = [
  'back_squat',
  'deadlift',
  'leg_press',
  'Barbell_Squat',
  'Barbell_Full_Squat',
  'Front_Barbell_Squat',
  'Barbell_Deadlift',
  'Sumo_Deadlift',
  'Leg_Press',
  'Hack_Squat',
];
const LB = 0.45359237;

export type Progression =
  | { kind: 'weight'; weightKg: number }
  | { kind: 'reps'; repsMin: number; repsMax: number | null }
  | { kind: 'seconds'; seconds: number };

/** Lo que se suma por tiempo cuando se completan todas las series */
export const SECONDS_STEP = 5;

/**
 * Sugerencia de sobrecarga progresiva: todas las series al tope del rango, con el mismo peso, dos sesiones seguidas
 * (esta y la anterior). Con peso: +2,5 kg / 5 lb (el doble en los básicos de pierna); sin peso: 2 repeticiones más.
 * Por tiempo: todas las series de esta sesión aguantando lo planeado → 5 s más.
 * No se sugiere si la última serie fue "al límite".
 */
export function progression(
  target: { sets: number | null; repsMin: number | null; repsMax: number | null; seconds?: number | null },
  current: readonly LoggedSet[],
  previous: readonly LoggedSet[],
  opts: { exerciseId: string; imperial: boolean },
): Progression | null {
  // Por tiempo: todas las series hechas aguantando lo planeado en esta sesión → 5 s más
  if (target.seconds) {
    const need = target.sets ?? current.length;
    const done = current.length >= need && need > 0 && current.every((s) => s.done && (s.seconds ?? 0) >= target.seconds!);
    return done && current.at(-1)?.effort !== 3 ? { kind: 'seconds', seconds: Math.min(3600, target.seconds + SECONDS_STEP) } : null;
  }
  const top = target.repsMax ?? target.repsMin;
  const need = target.sets ?? current.length;
  if (!top || !need || current.length < need || current.at(-1)?.effort === 3) return null;
  const atTop = (sets: readonly LoggedSet[]) => sets.length >= need && sets.every((s) => s.done && (s.reps ?? 0) >= top);
  if (!atTop(current) || !atTop(previous)) return null;
  const weight = Math.min(...current.map((s) => s.weightKg ?? 0));
  if (Math.min(...previous.map((s) => s.weightKg ?? 0)) < weight) return null;
  if (weight > 0) {
    const step = (LEG_BASICS.includes(opts.exerciseId) ? 2 : 1) * (opts.imperial ? 5 * LB : 2.5);
    return { kind: 'weight', weightKg: Math.round((weight + step) * 100) / 100 };
  }
  return {
    kind: 'reps',
    repsMin: Math.min(100, (target.repsMin ?? top) + 2),
    repsMax: target.repsMax === null ? null : Math.min(100, target.repsMax + 2),
  };
}

/** METs del cardio según el ejercicio (por defecto 7) */
export function cardioMet(exerciseId: string): number {
  const id = exerciseId.toLowerCase();
  if (/rope|skipping/.test(id)) return 11;
  if (/run|jog|sprint/.test(id)) return 9.8;
  if (/stair|step/.test(id)) return 9;
  if (/jump|climber|burpee/.test(id)) return 8;
  if (/bike|cycl|bicycl|spin/.test(id)) return 7.5;
  if (/elliptical/.test(id)) return 5;
  if (/walk/.test(id)) return 4.3;
  return 7;
}

export interface KcalExercise {
  kind: 'strength' | 'cardio';
  exerciseId: string;
  restS: number | null;
  sets: readonly LoggedSet[];
}

/**
 * Minutos de una sesión registrada después (sin hora de inicio y fin): las series hechas a 3 s por repetición
 * más su descanso, y el cardio con sus minutos.
 */
export function estimatedMinutes(exercises: readonly KcalExercise[]): number {
  let seconds = 0;
  for (const e of exercises) {
    for (const s of e.sets) {
      if (!s.done) continue;
      seconds += e.kind === 'cardio' ? (s.minutes ?? 0) * 60 : (s.seconds ?? (s.reps ?? 10) * 3) + (e.restS ?? DEFAULT_REST_S);
    }
  }
  return Math.round(seconds / 60);
}

/**
 * Calorías estimadas: METs × peso (kg) × horas. Cardio con los METs de cada ejercicio; el resto del tiempo es fuerza
 * a 5 METs (6 con descansos de 60 s o menos). Sin duración real se usa la estimada.
 */
export function sessionKcal(exercises: readonly KcalExercise[], minutes: number | null, weightKg: number): number {
  let kcal = 0;
  let cardioMin = 0;
  const rests: number[] = [];
  for (const e of exercises) {
    const done = e.sets.filter((s) => s.done);
    if (e.kind === 'cardio') {
      const m = done.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
      cardioMin += m;
      kcal += (cardioMet(e.exerciseId) * weightKg * m) / 60;
    } else if (done.length) {
      rests.push(e.restS ?? DEFAULT_REST_S);
    }
  }
  if (rests.length) {
    const strengthMin = Math.max(0, (minutes ?? estimatedMinutes(exercises)) - cardioMin);
    const met = rests.reduce((a, b) => a + b, 0) / rests.length <= 60 ? 6 : 5;
    kcal += (met * weightKg * strengthMin) / 60;
  }
  return Math.round(kcal);
}
