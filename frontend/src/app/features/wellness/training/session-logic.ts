import type { LastTime, SessionExercise, SessionSet, TrainingSession } from './sessions.service';
import { scaleSets, type PlanItem, type PlanRoutine } from './training-calc';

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
    effort: null,
    minutes: null,
    distanceKm: null,
    ...base,
  };
}

/**
 * Ejercicio de la sesión a partir de uno del plan: series según el volumen de la semana (descarga o recuperación),
 * con el peso y las repeticiones de la vez pasada en esa misma serie (o la última), si no, los del plan.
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
      return blankSet(newId, {
        weightKg: p?.weightKg ?? item.weightKg,
        reps: p?.reps ?? item.repsMin,
      });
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
