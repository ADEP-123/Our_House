import {
  STALE_MS,
  completeAll,
  doneVolume,
  durationMin,
  liveRecord,
  freeExercise,
  fromPlanItem,
  isStale,
  setsCount,
  statusOf,
  volumeKg,
} from './session-logic';
import type { LastTime } from './sessions.service';
import type { PlanItem } from './training-calc';

let n = 0;
const id = () => `id-${++n}`;
const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  id: 'p1',
  kind: 'strength',
  source: 'drawn',
  exerciseId: 'bench_press',
  sets: 4,
  repsMin: 8,
  repsMax: 12,
  seconds: null,
  weightKg: 50,
  restS: 90,
  minutes: null,
  distanceKm: null,
  ...over,
});
const set = (weightKg: number | null, reps: number | null, done = true) => ({
  id: id(),
  done,
  weightKg,
  reps,
  seconds: null as number | null,
  effort: null,
  minutes: null,
  distanceKm: null,
});

describe('sesión de entrenamiento', () => {
  it('desde el plan: series según la semana y lo de la vez pasada en cada serie', () => {
    const last: LastTime = {
      'drawn:bench_press': { date: '2026-11-25', sets: [set(60, 10), set(60, 9)] },
    };
    const e = fromPlanItem(item(), 1, last, id);
    expect(e.sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [60, 10, false],
      [60, 9, false],
      [60, 9, false],
      [60, 9, false],
    ]);
    expect(e).toMatchObject({ planItemId: 'p1', targetSets: 4, targetRepsMin: 8, restS: 90 });
    // Sin vez pasada: el peso del plan y el mínimo del rango; en recuperación al 60 %
    const fresh = fromPlanItem(item(), 0.6, {}, id);
    expect(fresh.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [50, 8],
      [50, 8],
    ]);
    const cardio = fromPlanItem(
      item({ kind: 'cardio', sets: null, minutes: 25, distanceKm: 4 }),
      1,
      {},
      id,
    );
    // El plan subió el peso (sugerencia aceptada): manda el del plan
    expect(fromPlanItem(item({ weightKg: 62.5 }), 1, last, id).sets[0]).toMatchObject({
      weightKg: 62.5,
      reps: 10,
    });
    expect(cardio.sets).toHaveLength(1);
    expect(cardio.sets[0]).toMatchObject({ minutes: 25, distanceKm: 4 });
  });

  it('por tiempo: los segundos del plan en cada serie (aunque la vez pasada fuera otro), sin repeticiones', () => {
    const plank = item({ exerciseId: 'plank', sets: 3, repsMin: null, repsMax: null, seconds: 45, weightKg: null });
    const fresh = fromPlanItem(plank, 1, {}, id);
    expect(fresh).toMatchObject({ targetSeconds: 45, targetRepsMin: null });
    expect(fresh.sets.map((s) => [s.seconds, s.reps])).toEqual([
      [45, null],
      [45, null],
      [45, null],
    ]);
    const last: LastTime = { 'drawn:plank': { date: '2026-11-25', sets: [{ ...set(null, null), seconds: 50 }] } };
    expect(fromPlanItem(plank, 1, last, id).sets.map((s) => s.seconds)).toEqual([45, 45, 45]);
  });

  it('ejercicio libre: 3 series (o las de la vez pasada)', () => {
    expect(freeExercise({ source: 'drawn', id: 'squat', cardio: false }, {}, id).sets).toHaveLength(
      3,
    );
    const last: LastTime = {
      'drawn:squat': { date: 'x', sets: [set(40, 5), set(40, 5), set(40, 5), set(40, 4)] },
    };
    expect(
      freeExercise({ source: 'drawn', id: 'squat', cardio: false }, last, id).sets.map(
        (s) => s.reps,
      ),
    ).toEqual([5, 5, 5, 4]);
  });

  it('marcar todo, estado, volumen, duración y sesión olvidada', () => {
    const ex = [fromPlanItem(item(), 1, {}, id)];
    ex[0]!.sets[0]!.done = true;
    expect(setsCount(ex)).toEqual({ done: 1, total: 4 });
    expect(statusOf(ex)).toBe('partial');
    expect(volumeKg(ex)).toBe(400);
    const all = completeAll(ex);
    expect(statusOf(all)).toBe('done');
    expect(volumeKg(all)).toBe(1600);
    expect(statusOf([])).toBe('partial');
    expect(
      durationMin({ startedAt: '2026-12-01T10:00:00Z', endedAt: '2026-12-01T10:52:20Z' }),
    ).toBe(52);
    expect(durationMin({ startedAt: null, endedAt: null })).toBeNull();
    const now = Date.parse('2026-12-01T20:00:00Z');
    expect(isStale(new Date(now - STALE_MS - 1000).toISOString(), now)).toBe(true);
    expect(isStale(new Date(now - 60_000).toISOString(), now)).toBe(false);
  });

  it('récord en vivo contra el historial y las demás series; volumen real por músculo', () => {
    const e = fromPlanItem(item({ sets: 3 }), 1, {}, id);
    e.sets = [
      { ...e.sets[0]!, done: true, weightKg: 60, reps: 10 },
      { ...e.sets[1]!, done: true, weightKg: 62.5, reps: 8 },
      { ...e.sets[2]!, done: true, weightKg: 62.5, reps: 8 },
    ];
    const before = { weightKg: 60, e1rm: 76, reps: null };
    expect(liveRecord(e, 1, before)).toBe('weight');
    // La tercera ya no supera a la segunda
    expect(liveRecord(e, 2, before)).toBeNull();
    // Sin historial no hay récord
    expect(liveRecord(e, 1, null)).toBeNull();

    const muscles = (x: { exerciseId: string }) =>
      x.exerciseId === 'bench'
        ? { primary: ['chest'], secondary: ['triceps', 'chest'] }
        : x.exerciseId === 'row'
          ? { primary: ['lats'], secondary: ['triceps'] }
          : null;
    expect(
      doneVolume(
        [
          { source: 'drawn', exerciseId: 'bench', sets: 4 },
          { source: 'drawn', exerciseId: 'row', sets: 2 },
          { source: 'drawn', exerciseId: 'gone', sets: 9 },
        ],
        muscles,
      ),
    ).toEqual({ chest: 4, triceps: 3, lats: 2 });
  });
});
