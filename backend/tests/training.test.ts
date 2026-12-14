import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayIn } from '../src/lib/recurrence.js';
import {
  bestOf,
  e1rm,
  estimatedMinutes,
  progression,
  sessionKcal,
  setRecord,
  deloadSets,
  rampWeek,
  routineMinutes,
  scaleSets,
  weekFactor,
  volumeStatus,
  warmupWeight,
  weeklyVolume,
  type PlanItem,
  type PlanRoutine,
} from '../src/lib/training.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const strength = (exerciseId: string, sets: number, extra: Partial<PlanItem> = {}): PlanItem => ({
  id: randomUUID(),
  kind: 'strength',
  source: 'drawn',
  exerciseId,
  sets,
  repsMin: 10,
  repsMax: null,
  seconds: null,
  weightKg: null,
  restS: 90,
  minutes: null,
  distanceKm: null,
  ...extra,
});

describe('cálculos del plan (lib/training.ts)', () => {
  it('es la misma copia que el frontend', () => {
    const back = readFileSync(new URL('../src/lib/training.ts', import.meta.url), 'utf8');
    const front = readFileSync(new URL('../../frontend/src/app/features/wellness/training/training-calc.ts', import.meta.url), 'utf8');
    expect(front).toBe(back);
  });

  it('volumen por grupo: principal 1, secundario 0,5, cuenta cada día y la descarga baja a la mitad', () => {
    const a: PlanRoutine = {
      id: 'a',
      name: 'A',
      items: [strength('bench', 4), strength('row', 3), { ...strength('run', 0), kind: 'cardio', sets: null, minutes: 20 }],
    };
    const muscles: Record<string, { primary: string[]; secondary: string[] }> = {
      bench: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
      row: { primary: ['lats'], secondary: ['biceps'] },
    };
    const plan = { routines: [a], days: { 1: 'a', 2: null, 3: null, 4: 'a', 5: null, 6: null, 7: null } as const };
    const v = weeklyVolume(plan, (i) => muscles[i.exerciseId] ?? null);
    expect(v).toEqual({ chest: 8, triceps: 4, shoulders: 4, lats: 6, biceps: 3 });
    expect(weeklyVolume(plan, (i) => muscles[i.exerciseId] ?? null, 0.5)).toEqual({
      chest: 4,
      triceps: 2,
      shoulders: 2,
      lats: 4,
      biceps: 2,
    });
    expect([deloadSets(1), deloadSets(3), deloadSets(4)]).toEqual([1, 2, 2]);
    expect([volumeStatus(5, 10), volumeStatus(10, 10), volumeStatus(25, 10), volumeStatus(26, 10), volumeStatus(0, 0)]).toEqual([
      'low',
      'ok',
      'ok',
      'high',
      'ok',
    ]);
  });

  it('recuperación: 60 % dos semanas, 80 % la tercera; la descarga manda', () => {
    expect([rampWeek('2026-11-30', '2026-11-30'), rampWeek('2026-11-30', '2026-12-13'), rampWeek('2026-11-30', '2026-12-14')]).toEqual([
      0, 1, 2,
    ]);
    expect(rampWeek('2026-11-30', '2026-12-21')).toBeNull();
    expect(rampWeek(null, '2026-12-01')).toBeNull();
    expect(weekFactor({ deloadUntil: null, rampStart: '2026-11-30' }, '2026-12-01')).toBe(0.6);
    expect(weekFactor({ deloadUntil: null, rampStart: '2026-11-30' }, '2026-12-15')).toBe(0.8);
    expect(weekFactor({ deloadUntil: '2026-12-02', rampStart: '2026-11-30' }, '2026-12-01')).toBe(0.5);
    expect(weekFactor({ deloadUntil: '2026-11-29', rampStart: null }, '2026-12-01')).toBe(1);
    expect([scaleSets(3, 0.6), scaleSets(4, 0.6), scaleSets(1, 0.6), scaleSets(4, 0.8), scaleSets(4, 1)]).toEqual([2, 2, 1, 3, 4]);
  });

  it('duración estimada y peso del calentamiento', () => {
    // 3 × 10 a 3 s + 2 descansos de 90 s = 270 s; 4 × 8-12 (10) + 3 × 60 s = 300 s; 1 cambio de 60 s; calentamiento 180 s → 810 s ≈ 15 min
    const r: PlanRoutine = { id: 'r', name: 'R', items: [strength('a', 3), strength('b', 4, { repsMin: 8, repsMax: 12, restS: 60 })] };
    expect(routineMinutes(r, true)).toBe(15);
    expect(routineMinutes(r, false)).toBe(10);
    expect(routineMinutes({ ...r, items: [] }, true)).toBe(5);
    expect(warmupWeight(62.5, 40)).toBe(25);
    expect(warmupWeight(null, 40)).toBeNull();
  });

  it('récords: peso máximo, 1RM (Epley, hasta 12 repeticiones) y repeticiones sin peso; la primera vez no cuenta', () => {
    expect(e1rm(100, 5)).toBe(116.5);
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 15)).toBeNull();
    const best = bestOf([
      { done: true, weightKg: 60, reps: 8 },
      { done: false, weightKg: 90, reps: 8 },
      { done: true, weightKg: null, reps: 12 },
    ]);
    expect(best).toEqual({ weightKg: 60, e1rm: 76, reps: 12, seconds: null });
    expect(setRecord({ done: true, weightKg: 62.5, reps: 3 }, best)).toBe('weight');
    expect(setRecord({ done: true, weightKg: 60, reps: 10 }, best)).toBe('e1rm');
    expect(setRecord({ done: true, weightKg: null, reps: 13 }, best)).toBe('reps');
    expect(setRecord({ done: true, weightKg: 70, reps: 5 }, null)).toBeNull();
  });

  it('por tiempo: récord "más tiempo aguantado" (con o sin peso) y 5 s más al completar todas las series', () => {
    const best = bestOf([
      { done: true, weightKg: null, reps: null, seconds: 40 },
      { done: true, weightKg: 10, reps: null, seconds: 45 },
      { done: false, weightKg: null, reps: null, seconds: 90 },
    ]);
    expect(best).toEqual({ weightKg: null, e1rm: null, reps: null, seconds: 45 });
    expect(setRecord({ done: true, weightKg: null, reps: null, seconds: 50 }, best)).toBe('seconds');
    expect(setRecord({ done: true, weightKg: 20, reps: null, seconds: 45 }, best)).toBeNull();
    // Antes solo por repeticiones: sin marca de tiempo no hay récord
    expect(setRecord({ done: true, weightKg: null, reps: null, seconds: 60 }, { weightKg: null, e1rm: null, reps: 10 })).toBeNull();
    const kg = { exerciseId: 'plank', imperial: false };
    const target = { sets: 2, repsMin: null, repsMax: null, seconds: 45 };
    const held = (secs: number[], effort: number | null = null) =>
      secs.map((seconds, n) => ({ done: true, weightKg: null, reps: null, seconds, effort: n === secs.length - 1 ? effort : null }));
    expect(progression(target, held([45, 47]), [], kg)).toEqual({ kind: 'seconds', seconds: 50 });
    expect(progression(target, held([45, 40]), [], kg)).toBeNull();
    expect(progression(target, held([45]), [], kg)).toBeNull();
    expect(progression(target, held([45, 45], 3), [], kg)).toBeNull();
  });

  it('subir peso: todas las series al tope dos sesiones seguidas; no si la última fue al límite', () => {
    const at = (w: number | null, reps: number[], effort: number | null = null) =>
      reps.map((r, n) => ({ done: true, weightKg: w, reps: r, effort: n === reps.length - 1 ? effort : null }));
    const target = { sets: 3, repsMin: 8, repsMax: 12 };
    const kg = { exerciseId: 'bench_press', imperial: false };
    expect(progression(target, at(60, [12, 12, 12]), at(60, [12, 12, 13]), kg)).toEqual({ kind: 'weight', weightKg: 62.5 });
    expect(progression(target, at(100, [12, 12, 12]), at(100, [12, 12, 12]), { exerciseId: 'deadlift', imperial: false })).toEqual({
      kind: 'weight',
      weightKg: 105,
    });
    expect(progression(target, at(60, [12, 12, 12]), at(60, [12, 12, 12]), { ...kg, imperial: true })).toEqual({
      kind: 'weight',
      weightKg: 62.27,
    });
    expect(progression(target, at(60, [12, 12, 11]), at(60, [12, 12, 12]), kg)).toBeNull();
    expect(progression(target, at(60, [12, 12, 12]), at(57.5, [12, 12, 12]), kg)).toBeNull();
    expect(progression(target, at(60, [12, 12, 12], 3), at(60, [12, 12, 12]), kg)).toBeNull();
    expect(progression(target, at(60, [12, 12]), at(60, [12, 12, 12]), kg)).toBeNull();
    expect(progression(target, at(null, [12, 12, 12]), at(null, [12, 12, 12]), kg)).toEqual({ kind: 'reps', repsMin: 10, repsMax: 14 });
  });

  it('calorías: cardio con sus METs y el resto como fuerza; sin duración, la estimada', () => {
    const strength = { kind: 'strength' as const, exerciseId: 'squat', restS: 60, sets: [{ done: true, weightKg: 50, reps: 10 }] };
    const run = {
      kind: 'cardio' as const,
      exerciseId: 'Running_Treadmill',
      restS: null,
      sets: [{ done: true, weightKg: null, reps: null, minutes: 30 }],
    };
    // 30 min de carrera a 9,8 METs + 30 min de fuerza con descansos cortos (6 METs), 80 kg
    expect(sessionKcal([strength, run], 60, 80)).toBe(Math.round(9.8 * 40 + 6 * 40));
    // Sin duración: 10 × 3 s + 60 s = 1,5 min → 2 min de fuerza a 6 METs
    expect(sessionKcal([strength], null, 80)).toBe(Math.round((6 * 80 * 2) / 60));
  });

  it('por tiempo: la duración usa los segundos de cada serie en lugar de 3 s por repetición', () => {
    const plank = { kind: 'strength' as const, exerciseId: 'plank', restS: 60, sets: [1, 2, 3].map(() => ({ done: true, weightKg: null, reps: null, seconds: 60 })) };
    // 3 × (60 s + 60 s de descanso) = 6 min
    expect(estimatedMinutes([plank])).toBe(6);
    const r: PlanRoutine = { id: 'r', name: 'R', items: Array.from({ length: 4 }, (_, n) => strength(`p${n}`, 3, { repsMin: null, seconds: 90, restS: 60 })) };
    // 4 × (3 × 90 s + 2 × 60 s) + 3 min de cambios = 29 min → 30
    expect(routineMinutes(r, false)).toBe(30);
  });
});

describe('planes de entrenamiento (API)', () => {
  beforeEach(resetDb);

  const routine = (name: string, items: Record<string, unknown>[] = []) => ({ id: randomUUID(), name, items });
  const item = (exerciseId: string, extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    kind: 'strength',
    source: 'drawn',
    exerciseId,
    sets: 3,
    repsMin: 10,
    ...extra,
  });
  const post = (u: User, body: Record<string, unknown>) => u.agent.post('/api/training/plans').send(body);

  it('crear (el primero queda activo), reenviar sin duplicar, editar, activar otro, duplicar y borrar', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const a = routine('Día A: Torso', [
      item('bench_press', { weightKg: 60.004, restS: 120 }),
      item('Barbell_Deadlift', { source: 'library', repsMin: 6, repsMax: 8 }),
      { id: randomUUID(), kind: 'cardio', source: 'library', exerciseId: 'Running_Treadmill', minutes: 20, distanceKm: 3 },
    ]);
    const b = routine('Día B: Pierna', [item('squat')]);
    const id = randomUUID();
    const body = { id, name: 'Mi plan', routines: [a, b], days: { 1: a.id, 3: b.id, 5: a.id } };
    const plan = (await post(ana, body).expect(201)).body.plan;
    expect(plan).toMatchObject({ id, name: 'Mi plan', place: 'gym', warmup: true, active: true, deloadUntil: null });
    expect(plan.days).toEqual({ 1: a.id, 2: null, 3: b.id, 4: null, 5: a.id, 6: null, 7: null });
    expect(plan.routines[0].items[0]).toMatchObject({
      exerciseId: 'bench_press',
      sets: 3,
      repsMin: 10,
      repsMax: null,
      weightKg: 60,
      restS: 120,
    });
    expect(plan.routines[0].items[1]).toMatchObject({ source: 'library', repsMin: 6, repsMax: 8, restS: 90 });
    expect(plan.routines[0].items[2]).toMatchObject({ kind: 'cardio', minutes: 20, distanceKm: 3, sets: null, restS: null });
    await post(ana, body).expect(201);
    expect((await ana.agent.get('/api/training/plans').expect(200)).body.plans).toHaveLength(1);

    // Editar: quitar la rutina B deja el miércoles en descanso solo si no se reasigna
    const edited = (
      await ana.agent
        .put(`/api/training/plans/${id}`)
        .send({ name: 'Plan torso', place: 'home', warmup: false, routines: [a], days: { 1: a.id } })
        .expect(200)
    ).body.plan;
    expect(edited).toMatchObject({ name: 'Plan torso', place: 'home', warmup: false, active: true });
    expect(edited.routines).toHaveLength(1);
    expect(edited.days[3]).toBeNull();

    const copy = (await ana.agent.post(`/api/training/plans/${id}/duplicate`).expect(201)).body.plan;
    expect(copy).toMatchObject({ name: 'Plan torso (copia)', active: false, place: 'home' });
    expect(copy.routines[0].id).not.toBe(a.id);
    expect(copy.days[1]).toBe(copy.routines[0].id);
    expect((await ana.agent.post(`/api/training/plans/${id}/duplicate`).expect(201)).body.plan.name).toBe('Plan torso (copia 2)');

    await ana.agent.post(`/api/training/plans/${copy.id}/activate`).expect(200);
    const list = (await ana.agent.get('/api/training/plans').expect(200)).body;
    expect(list.plans.filter((p: { active: boolean }) => p.active).map((p: { id: string }) => p.id)).toEqual([copy.id]);
    expect(list.plans[0].id).toBe(copy.id);
    expect(list.minimums).toMatchObject({ chest: 10, calves: 6 });

    await ana.agent.delete(`/api/training/plans/${id}`).expect(204);
    await ana.agent.get(`/api/training/plans/${id}`).expect(404);
  });

  it('ejercicios por tiempo: segundos en lugar de repeticiones; sin ninguno de los dos, error', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const r = routine('Core', [
      item('plank', { repsMin: 10, repsMax: 12, seconds: 45, weightKg: 10 }),
      item('squat'),
    ]);
    const plan = (await post(ana, { name: 'Core', routines: [r], days: { 1: r.id } }).expect(201)).body.plan;
    expect(plan.routines[0].items[0]).toMatchObject({ seconds: 45, repsMin: null, repsMax: null, weightKg: 10, sets: 3 });
    expect(plan.routines[0].items[1]).toMatchObject({ seconds: null, repsMin: 10 });

    const none = routine('X', [item('plank', { repsMin: null })]);
    const res = await post(ana, { name: 'Malo', routines: [none] }).expect(400);
    expect(res.body.fields['routines.0.items.0.repsMin']).toBe('TRAINING_REPS_INVALID');
    const long = routine('Y', [item('plank', { repsMin: null, seconds: 4000 })]);
    expect((await post(ana, { name: 'Malo', routines: [long] }).expect(400)).body.fields['routines.0.items.0.seconds']).toBe('TRAINING_SECONDS_INVALID');
  });

  it('valida ejercicios, rangos, días, nombres e ids; los planes son de cada persona', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const a = routine('A', [item('no_existe'), item('squat', { repsMin: 12, repsMax: 10 })]);
    let res = await post(ana, { name: 'X', routines: [a], days: { 2: randomUUID() } }).expect(400);
    expect(res.body.fields).toEqual({ 'routines.0.items.1.repsMax': 'TRAINING_REPS_RANGE' });
    a.items[1] = item('squat');
    res = await post(ana, { name: 'X', routines: [a], days: { 2: randomUUID() } }).expect(400);
    expect(res.body.fields).toEqual({
      'routines.0.items.0.exerciseId': 'TRAINING_EXERCISE_INVALID',
      'days.2': 'TRAINING_DAY_ROUTINE_INVALID',
    });
    const b = routine('B', [item('squat', { sets: 0 })]);
    expect((await post(ana, { name: 'X', routines: [b] }).expect(400)).body.fields).toEqual({
      'routines.0.items.0.sets': 'TRAINING_SETS_INVALID',
    });
    const ok = routine('A', [item('squat')]);
    await post(ana, { name: 'Fuerza', routines: [ok] }).expect(201);
    expect((await post(ana, { name: 'fuerza', routines: [] }).expect(400)).body.fields).toEqual({ name: 'TRAINING_NAME_TAKEN' });
    // Como lo manda el editor: todos los campos, los que no aplican en null
    const full = routine('Completa', [
      item('squat', { repsMax: null, weightKg: null, minutes: null, distanceKm: null }),
      {
        id: randomUUID(),
        kind: 'cardio',
        source: 'drawn',
        exerciseId: 'jumping_jack',
        minutes: 10,
        distanceKm: null,
        sets: null,
        repsMin: null,
        repsMax: null,
        weightKg: null,
        restS: null,
      },
    ]);
    await post(ana, { name: 'Completa', routines: [full] }).expect(201);
    const wrong = routine('Mal', [item('squat', { minutes: 5 })]);
    expect((await post(ana, { name: 'Mal', routines: [wrong] }).expect(400)).body.error).toBe('VALIDATION');
    // Reusar ids de rutinas de otro plan
    expect((await post(beto, { name: 'Copia', routines: [ok] }).expect(400)).body.error).toBe('TRAINING_ID_TAKEN');
    const anaPlan = (await ana.agent.get('/api/training/plans')).body.plans[0].id;
    await beto.agent.get(`/api/training/plans/${anaPlan}`).expect(404);
    await beto.agent.delete(`/api/training/plans/${anaPlan}`).expect(404);
  });

  it('ejercicios propios: los míos y los compartidos; si se borran siguen en el plan', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const custom = (u: User, name: string, shared = false) =>
      u.agent
        .post('/api/exercises/custom')
        .send({ name, primary: ['chest'], shared })
        .expect(201)
        .then((r) => r.body.exercise.id as string);
    const mine = await custom(ana, 'Mío');
    const shared = await custom(beto, 'Compartido', true);
    const hidden = await custom(beto, 'Privado');
    const c = (exerciseId: string) => item(exerciseId, { source: 'custom' });
    const bad = await post(ana, { name: 'P', routines: [routine('A', [c(mine), c(shared), c(hidden)])] }).expect(400);
    expect(bad.body.fields).toEqual({ 'routines.0.items.2.exerciseId': 'TRAINING_EXERCISE_INVALID' });
    const r = routine('A', [c(mine), c(shared)]);
    const plan = (await post(ana, { name: 'P', routines: [r] }).expect(201)).body.plan;
    await beto.agent.delete(`/api/exercises/custom/${shared}`).expect(204);
    // Guardar de nuevo con el ejercicio borrado no falla (queda como "ejercicio borrado")
    await ana.agent
      .put(`/api/training/plans/${plan.id}`)
      .send({ name: 'P', routines: [r] })
      .expect(200);
  });

  it('semana de descarga: hoy y 6 días más; se puede terminar antes', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const plan = (await post(ana, { name: 'P', routines: [] }).expect(201)).body.plan;
    const on = (await ana.agent.put(`/api/training/plans/${plan.id}/deload`).send({ on: true }).expect(200)).body.plan;
    const today = todayIn('UTC');
    const end = new Date(`${today}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    expect(on.deloadUntil).toBe(end.toISOString().slice(0, 10));
    expect((await ana.agent.put(`/api/training/plans/${plan.id}/deload`).send({ on: false }).expect(200)).body.plan.deloadUntil).toBeNull();
  });

  it('mínimos por grupo: se guardan solo los cambiados y vuelven al de la app', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const set = (minimums: Record<string, unknown>) => ana.agent.put('/api/training/minimums').send({ minimums });
    expect((await set({ calves: 10, chest: 12 }).expect(200)).body.minimums).toMatchObject({ calves: 10, chest: 12, lats: 10, biceps: 6 });
    expect((await set({ chest: 10 }).expect(200)).body.minimums).toMatchObject({ calves: 10, chest: 10 });
    expect((await set({ wings: 3 }).expect(400)).body.error).toBe('VALIDATION');
    expect((await set({ abs: 41 }).expect(400)).body.fields).toEqual({ 'minimums.abs': 'TRAINING_MINIMUM_INVALID' });
    expect((await ana.agent.get('/api/training/minimums').expect(200)).body.minimums.calves).toBe(10);
  });

  it('aceptar la sugerencia: sube el peso o las repeticiones de un ejercicio del plan', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const bench = item('bench_press', { weightKg: 60, repsMin: 8, repsMax: 12 });
    const push = item('push_up', { repsMin: 10, repsMax: 15 });
    const a = routine('A', [bench, push]);
    const plan = (await post(ana, { name: 'P', routines: [a], days: { 1: a.id } }).expect(201)).body.plan;
    const patch = (u: User, itemId: string, body: Record<string, unknown>) =>
      u.agent.patch(`/api/training/plans/${plan.id}/items/${itemId}`).send(body);
    const up = (await patch(ana, bench.id, { weightKg: 62.5 }).expect(200)).body.plan;
    expect(up.routines[0].items[0]).toMatchObject({ weightKg: 62.5, repsMin: 8, repsMax: 12 });
    const reps = (await patch(ana, push.id, { repsMin: 12, repsMax: 17 }).expect(200)).body.plan;
    expect(reps.routines[0].items[1]).toMatchObject({ repsMin: 12, repsMax: 17, weightKg: null });
    expect((await patch(ana, push.id, { repsMin: 12, repsMax: 11 }).expect(400)).body.error).toBe('VALIDATION');
    // Por tiempo: suben los segundos; las repeticiones no tocan uno por tiempo
    const plank = item('plank', { repsMin: null, seconds: 45 });
    const b = routine('B', [plank]);
    const p2 = (await ana.agent.put(`/api/training/plans/${plan.id}`).send({ name: 'P', routines: [a, b], days: { 1: a.id } }).expect(200)).body.plan;
    expect(p2.routines[1].items[0]).toMatchObject({ seconds: 45 });
    const secs = (await patch(ana, plank.id, { seconds: 50 }).expect(200)).body.plan;
    expect(secs.routines[1].items[0]).toMatchObject({ seconds: 50, repsMin: null });
    const kept = (await patch(ana, plank.id, { repsMin: 12, repsMax: null }).expect(200)).body.plan;
    expect(kept.routines[1].items[0]).toMatchObject({ seconds: 50, repsMin: null });
    await patch(ana, randomUUID(), { weightKg: 50 }).expect(404);
    await patch(beto, bench.id, { weightKg: 100 }).expect(404);
  });
});
