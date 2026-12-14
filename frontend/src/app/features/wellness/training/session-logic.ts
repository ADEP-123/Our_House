import type { LastTime, SessionExercise, SessionSet, TrainingSession } from './sessions.service';
import {
  bestOf,
  scaleSets,
  setRecord,
  type Best,
  type ExerciseMuscles,
  type PlanItem,
  type PlanRoutine,
  type RecordKind,
} from './training-calc';

/** Una sesión en vivo que se cierra sola como incompleta pasado este tiempo */
export const STALE_MS = 6 * 60 * 60 * 1000;

export const exerciseKey = (e: Pick<SessionExercise, 'source' | 'exerciseId'>) =>
  `${e.source}:${e.exerciseId}`;

export function blankSet(newId: () => string, base: Partial<SessionSet> = {}): SessionSet {
  return {
    id: newId(),
    done: false,
    weightKg: null,
    reps: null,
    seconds: null,
    effort: null,
    minutes: null,
    distanceKm: null,
    ...base,
  };
}

/**
 * Ejercicio de la sesión a partir de uno del plan: series según el volumen de la semana (descarga o recuperación),
 * con el peso y las repeticiones de la vez pasada en esa misma serie (o la última), si no, los del plan.
 * El peso es el mayor entre la vez pasada y el plan.
 */
export function fromPlanItem(
  item: PlanItem,
  factor: number,
  last: LastTime,
  newId: () => string,
): SessionExercise {
  const prev = last[`${item.source}:${item.exerciseId}`]?.sets ?? [];
  const base = {
    id: newId(),
    kind: item.kind,
    source: item.source,
    exerciseId: item.exerciseId,
    planItemId: item.id,
    targetSets: item.sets,
    targetRepsMin: item.repsMin,
    targetRepsMax: item.repsMax,
    targetSeconds: item.seconds,
    restS: item.restS,
  };
  if (item.kind === 'cardio') {
    const p = prev[0];
    return {
      ...base,
      sets: [
        blankSet(newId, {
          minutes: p?.minutes ?? item.minutes,
          distanceKm: p?.distanceKm ?? item.distanceKm,
        }),
      ],
    };
  }
  const count = scaleSets(item.sets ?? 1, factor);
  return {
    ...base,
    sets: Array.from({ length: count }, (_, n) => {
      const p = prev[n] ?? prev.at(-1);
      // Si el plan subió el peso (sugerencia aceptada), manda el del plan
      const w = Math.max(p?.weightKg ?? 0, item.weightKg ?? 0);
      // Por tiempo: lo aguantado la vez pasada (si fue por tiempo), si no, lo del plan
      return item.seconds
        ? blankSet(newId, { weightKg: w || null, seconds: p?.seconds ?? item.seconds })
        : blankSet(newId, { weightKg: w || null, reps: p?.reps ?? item.repsMin });
    }),
  };
}

/** Ejercicio agregado a mano (sesión libre o extra): 3 series con lo de la vez pasada */
export function freeExercise(
  e: { source: SessionExercise['source']; id: string; cardio: boolean },
  last: LastTime,
  newId: () => string,
): SessionExercise {
  const prev = last[`${e.source}:${e.id}`]?.sets ?? [];
  const base = {
    id: newId(),
    kind: (e.cardio ? 'cardio' : 'strength') as SessionExercise['kind'],
    source: e.source,
    exerciseId: e.id,
    planItemId: null,
    targetSets: null,
    targetRepsMin: null,
    targetRepsMax: null,
    targetSeconds: null,
    restS: e.cardio ? null : 90,
  };
  if (e.cardio)
    return {
      ...base,
      sets: [
        blankSet(newId, {
          minutes: prev[0]?.minutes ?? 20,
          distanceKm: prev[0]?.distanceKm ?? null,
        }),
      ],
    };
  const count = Math.max(3, prev.length);
  return {
    ...base,
    sets: Array.from({ length: count }, (_, n) => {
      const p = prev[n] ?? prev.at(-1);
      return blankSet(newId, { weightKg: p?.weightKg ?? null, reps: p?.reps ?? 10 });
    }),
  };
}

export function fromRoutine(
  routine: PlanRoutine,
  factor: number,
  last: LastTime,
  newId: () => string,
): SessionExercise[] {
  return routine.items.map((i) => fromPlanItem(i, factor, last, newId));
}

/** "Marcar todo como completado": las series que faltan quedan hechas con lo que tenían cargado */
export function completeAll(exercises: SessionExercise[]): SessionExercise[] {
  return exercises.map((e) => ({
    ...e,
    sets: e.sets.map((s) => (s.done ? s : { ...s, done: true })),
  }));
}

export function setsCount(exercises: SessionExercise[]): { done: number; total: number } {
  const all = exercises.flatMap((e) => e.sets);
  return { done: all.filter((s) => s.done).length, total: all.length };
}

/** Peso × repeticiones de las series hechas de fuerza */
export function volumeKg(exercises: SessionExercise[]): number {
  return exercises
    .filter((e) => e.kind === 'strength')
    .flatMap((e) => e.sets)
    .filter((s) => s.done)
    .reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
}

/** Estado al guardar: completa si se hicieron todas las series */
export function statusOf(exercises: SessionExercise[]): TrainingSession['status'] {
  const { done, total } = setsCount(exercises);
  return total > 0 && done === total ? 'done' : 'partial';
}

/** Una sesión en vivo empezada hace más de 6 horas */
export function isStale(startedAt: string | null, now = Date.now()): boolean {
  return !!startedAt && now - Date.parse(startedAt) > STALE_MS;
}

/** Duración en minutos (redondeada) */
export function durationMin(s: Pick<TrainingSession, 'startedAt' | 'endedAt'>): number | null {
  if (!s.startedAt || !s.endedAt) return null;
  return Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000));
}

/**
 * Récord de la serie recién marcada: contra las mejores marcas de antes (del servidor) y las series anteriores
 * hechas de esta sesión, igual que la ficha del servidor. Sin historial no hay récord.
 */
export function liveRecord(
  e: SessionExercise,
  n: number,
  before: Best | null | undefined,
): RecordKind | null {
  const set = e.sets[n];
  if (!set || !before || e.kind !== 'strength') return null;
  return setRecord(set, bestOf(e.sets.slice(0, n), before));
}

/** Volumen real: series hechas por grupo muscular (principal 1, secundario 0,5) */
export function doneVolume(
  sets: { source: SessionExercise['source']; exerciseId: string; sets: number }[],
  musclesOf: (e: {
    source: SessionExercise['source'];
    exerciseId: string;
  }) => ExerciseMuscles | null,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of sets) {
    const m = musclesOf(x);
    if (!m) continue;
    for (const p of m.primary) out[p] = (out[p] ?? 0) + x.sets;
    for (const s of m.secondary) if (!m.primary.includes(s)) out[s] = (out[s] ?? 0) + x.sets * 0.5;
  }
  return out;
}
