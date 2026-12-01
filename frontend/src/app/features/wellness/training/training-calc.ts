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
    seconds += sets * reps * 3 + (sets - 1) * (item.restS ?? DEFAULT_REST_S);
  }
  seconds += Math.max(0, routine.items.length - 1) * 60;
  if (warmup && strength) seconds += 180;
  return Math.max(5, Math.round(seconds / 300) * 5);
}
