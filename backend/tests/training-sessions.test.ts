import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const set = (weightKg: number | null, reps: number | null, done = true, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  done,
  weightKg,
  reps,
  ...extra,
});
const exercise = (exerciseId: string, sets: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  kind: 'strength',
  source: 'drawn',
  exerciseId,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 12,
  restS: 90,
  sets,
  ...extra,
});
const save = (u: User, id: string, body: Record<string, unknown>) => u.agent.put(`/api/training/sessions/${id}`).send(body);

describe('registro de entrenamientos (API)', () => {
  beforeEach(resetDb);
  const today = () => todayIn('UTC');

  it('guardar una sesión completa, reenviarla sin duplicar y verla en el historial con totales', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const id = randomUUID();
    const body = {
      routineName: 'Día A: Torso',
      date: today(),
      startedAt: '2026-12-01T15:00:00Z',
      endedAt: '2026-12-01T15:52:00Z',
      status: 'done',
      exercises: [
        exercise('bench_press', [set(60, 10, true, { effort: 2 }), set(60, 9), set(60.004, 8, false)]),
        {
          ...exercise('Running_Treadmill', [{ id: randomUUID(), done: true, minutes: 20, distanceKm: 3.2 }]),
          kind: 'cardio',
          source: 'library',
        },
      ],
    };
    const s = (await save(ana, id, body).expect(200)).body.session;
    expect(s).toMatchObject({ id, routineName: 'Día A: Torso', status: 'done', loggedLater: false, factor: 1 });
    expect(s.exercises[0].sets.map((t: { reps: number }) => t.reps)).toEqual([10, 9, 8]);
    expect(s.exercises[0].sets[2]).toMatchObject({ weightKg: 60, done: false, effort: null });
    expect(s.exercises[1].sets[0]).toMatchObject({ minutes: 20, distanceKm: 3.2 });
    await save(ana, id, body).expect(200);

    const list = (await ana.agent.get('/api/training/sessions').expect(200)).body;
    expect(list.sessions).toHaveLength(1);
    expect(list.sessions[0]).toMatchObject({ exercises: 2, setsDone: 3, setsTotal: 4, volumeKg: 1140, cardioMinutes: 20 });

    // Reemplazar: menos series
    body.exercises = [exercise('bench_press', [set(62.5, 8)])];
    await save(ana, id, body).expect(200);
    expect((await ana.agent.get(`/api/training/sessions/${id}`)).body.session.exercises).toHaveLength(1);
    await ana.agent.delete(`/api/training/sessions/${id}`).expect(204);
    await ana.agent.get(`/api/training/sessions/${id}`).expect(404);
  });

  it('por tiempo: guarda lo planeado y los segundos de cada serie', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const id = randomUUID();
    const plank = {
      ...exercise('plank', [
        { id: randomUUID(), done: true, seconds: 45 },
        { id: randomUUID(), done: true, seconds: 38, weightKg: 10 },
      ]),
      targetSets: 2,
      targetRepsMin: null,
      targetRepsMax: null,
      targetSeconds: 45,
    };
    const s = (await save(ana, id, { date: today(), status: 'done', exercises: [plank] }).expect(200)).body.session;
    expect(s.exercises[0]).toMatchObject({ targetSeconds: 45, targetRepsMin: null });
    expect(s.exercises[0].sets.map((t: { seconds: number; reps: number | null }) => [t.seconds, t.reps])).toEqual([
      [45, null],
      [38, null],
    ]);
    // Otra sesión aguantando más: récord de tiempo
    const again = { ...plank, id: randomUUID(), sets: [{ id: randomUUID(), done: true, seconds: 50 }] };
    const s2 = (await save(ana, randomUUID(), { date: today(), startedAt: new Date().toISOString(), status: 'done', exercises: [again] }).expect(200)).body.session;
    expect(s2.records).toEqual([expect.objectContaining({ kind: 'seconds', value: 50 })]);
    const bad = { ...plank, sets: [{ id: randomUUID(), done: true, seconds: 4000 }] };
    await save(ana, randomUUID(), { date: today(), status: 'done', exercises: [bad] }).expect(400);
  });

  it('la última vez de cada ejercicio: solo series hechas, sin la sesión que se edita', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const old = randomUUID();
    const recent = randomUUID();
    await save(ana, old, { date: addDays(today(), -7), status: 'done', exercises: [exercise('squat', [set(40, 12)])] }).expect(200);
    await save(ana, recent, {
      date: addDays(today(), -2),
      status: 'partial',
      exercises: [exercise('squat', [set(45, 10), set(45, 8), set(45, null, false)]), exercise('bench_press', [set(50, 5, false)])],
    }).expect(200);
    const last = (await ana.agent.get('/api/training/last?exercises=drawn:squat,drawn:bench_press,drawn:nada').expect(200)).body.last;
    expect(Object.keys(last)).toEqual(['drawn:squat']);
    expect(last['drawn:squat']).toMatchObject({ date: addDays(today(), -2) });
    expect(last['drawn:squat'].sets.map((s: { reps: number }) => s.reps)).toEqual([10, 8]);
    const except = (await ana.agent.get(`/api/training/last?exercises=drawn:squat&except=${recent}`)).body.last;
    expect(except['drawn:squat'].date).toBe(addDays(today(), -7));
  });

  it('valida fecha, ejercicios, ids y dueño', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const id = randomUUID();
    expect((await save(ana, id, { date: addDays(today(), 3), status: 'done', exercises: [] }).expect(400)).body.fields).toEqual({
      date: 'TRAINING_DATE_FUTURE',
    });
    expect(
      (await save(ana, id, { date: today(), status: 'done', exercises: [exercise('no_existe', [])] }).expect(400)).body.fields,
    ).toEqual({ 'exercises.0.exerciseId': 'TRAINING_EXERCISE_INVALID' });
    expect(
      (
        await save(ana, id, { date: today(), status: 'done', exercises: [exercise('squat', [set(10, 5, true, { effort: 4 })])] }).expect(
          400,
        )
      ).body.fields,
    ).toEqual({ 'exercises.0.sets.0.effort': 'TRAINING_EFFORT_INVALID' });
    const ex = exercise('squat', [set(10, 5)]);
    await save(ana, id, { date: today(), status: 'done', exercises: [ex] }).expect(200);
    // Otra persona no puede usar ni ver la misma sesión ni sus ids
    expect((await save(beto, id, { date: today(), status: 'done', exercises: [] }).expect(409)).body.error).toBe('TRAINING_ID_TAKEN');
    expect((await save(beto, randomUUID(), { date: today(), status: 'done', exercises: [ex] }).expect(409)).body.error).toBe(
      'TRAINING_ID_TAKEN',
    );
    await beto.agent.get(`/api/training/sessions/${id}`).expect(404);
    expect((await beto.agent.get('/api/training/sessions')).body.sessions).toEqual([]);
  });

  it('notas por ejercicio: guardar, cambiar y borrar con texto vacío', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const put = (note: string) => ana.agent.put('/api/training/notes').send({ source: 'drawn', exerciseId: 'leg_press', note });
    expect((await put('  Asiento en 4 ').expect(200)).body.notes).toEqual({ 'drawn:leg_press': 'Asiento en 4' });
    expect((await put('Asiento en 5').expect(200)).body.notes).toEqual({ 'drawn:leg_press': 'Asiento en 5' });
    expect((await put('').expect(200)).body.notes).toEqual({});
    expect((await put('x'.repeat(201)).expect(400)).body.fields).toEqual({ note: 'TRAINING_NOTE_TOO_LONG' });
  });

  it('récords contra las sesiones anteriores, mejores marcas en "la última vez", calorías y la semana', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    // Sin peso en el perfil no hay calorías
    const first = randomUUID();
    await save(ana, first, {
      date: addDays(today(), -7),
      startedAt: '2026-11-20T10:00:00Z',
      status: 'done',
      exercises: [exercise('bench_press', [set(60, 8), set(60, 8)]), exercise('push_up', [set(null, 15)])],
    }).expect(200);
    const s1 = (await ana.agent.get(`/api/training/sessions/${first}`)).body.session;
    expect(s1).toMatchObject({ kcal: null, records: [] });

    await ana.agent
      .put('/api/fitness/profile')
      .send({
        sex: 'female',
        birthDate: '1990-05-01',
        heightCm: 165,
        activity: 'moderate',
        units: 'metric',
        goal: 'maintain',
        viewers: [],
        weightKg: 60,
      })
      .expect(200);
    const id = randomUUID();
    const b = exercise('bench_press', [set(60, 10), set(62.5, 6), set(62.5, 7)]);
    const p = exercise('push_up', [set(null, 14), set(null, 18)]);
    const s = (
      await save(ana, id, {
        date: today(),
        startedAt: '2026-12-01T15:00:00Z',
        endedAt: '2026-12-01T16:00:00Z',
        status: 'done',
        exercises: [b, p],
      }).expect(200)
    ).body.session;
    // 60 × 10 sube el 1RM (80 contra 76); 62,5 sube el peso máximo; 62,5 × 7 no supera 80; 18 flexiones superan 15
    expect(s.records).toEqual([
      { exerciseId: b.id, setId: b.sets[0]!.id, kind: 'e1rm', value: 80 },
      { exerciseId: b.id, setId: b.sets[1]!.id, kind: 'weight', value: 62.5 },
      { exerciseId: p.id, setId: p.sets[1]!.id, kind: 'reps', value: 18 },
    ]);
    // 1 h de fuerza con descansos de 90 s: 5 METs × 60 kg
    expect(s.kcal).toBe(300);
    // La sesión vieja sigue sin récords (solo cuentan las anteriores)
    expect((await ana.agent.get(`/api/training/sessions/${first}`)).body.session.records).toEqual([]);

    const last = (await ana.agent.get(`/api/training/last?exercises=drawn:bench_press,drawn:push_up&except=${id}`)).body.last;
    expect(last['drawn:bench_press'].best).toEqual({ weightKg: 60, e1rm: 76, reps: null, seconds: null });
    expect(last['drawn:push_up'].best).toEqual({ weightKg: null, e1rm: null, reps: 15, seconds: null });

    const week = (await ana.agent.get('/api/training/week').expect(200)).body;
    expect(week.today).toBe(today());
    expect(week.sessions.map((x: { id: string }) => x.id)).toContain(id);
    expect(week.sets).toEqual(expect.arrayContaining([{ source: 'drawn', exerciseId: 'bench_press', sets: 3 }]));
  });
});
