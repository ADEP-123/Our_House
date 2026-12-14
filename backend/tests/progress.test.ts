import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { weekStart } from '../src/lib/foods.js';
import { compliance, curve, dayStreak, period, records, weekStreak, type DoneSet } from '../src/lib/progress.js';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const today = () => todayIn('UTC');

describe('cálculos del dashboard', () => {
  // Miércoles 9 de diciembre de 2026
  const wed = '2026-12-09';

  it('período en semanas completas y el anterior del mismo largo; "todo" desde el lunes del primer dato', () => {
    expect(period('4w', wed, null)).toEqual({ from: '2026-11-16', to: wed, weeks: 4, prev: { from: '2026-10-19', to: '2026-11-15' } });
    expect(period('all', wed, '2026-11-26')).toEqual({ from: '2026-11-23', to: wed, weeks: 3, prev: null });
    expect(period('all', wed, null)).toMatchObject({ from: '2026-12-07', weeks: 1 });
  });

  it('racha de semanas: al menos los días del plan; la semana en curso suma si ya se cumplió y no rompe si no', () => {
    // Plan de 2 días: semana del 16 cumplida, la del 23 no, la del 30 cumplida, la actual con un día
    const trained = ['2026-11-16', '2026-11-19', '2026-11-24', '2026-11-30', '2026-12-03', '2026-12-07'];
    expect(weekStreak(trained, 2, wed)).toEqual({ current: 1, best: 1, since: '2026-11-30' });
    expect(weekStreak([...trained, '2026-12-08'], 2, wed)).toEqual({ current: 2, best: 2, since: '2026-11-30' });
    // Sin plan basta un día por semana
    expect(weekStreak(trained, 0, wed)).toEqual({ current: 4, best: 4, since: '2026-11-16' });
    expect(weekStreak([], 3, wed)).toEqual({ current: 0, best: 0, since: null });
  });

  it('racha de días anotados: hoy sin anotar no la rompe', () => {
    expect(dayStreak(['2026-12-01', '2026-12-02', '2026-12-07', '2026-12-08'], wed)).toEqual({ current: 2, best: 2, since: '2026-12-07' });
    expect(dayStreak(['2026-12-07', '2026-12-08', wed], wed)).toEqual({ current: 3, best: 3, since: '2026-12-07' });
    expect(dayStreak(['2026-12-06'], wed)).toEqual({ current: 0, best: 1, since: null });
  });

  it('cumplimiento: sin pasarse de lo planeado por semana; en la semana en curso solo los días que ya pasaron', () => {
    // Plan lunes y jueves; del 30 nov al 9 dic: lunes 30 y martes 1 (2 de 2), lunes 7 (1 de 1: el jueves 10 no ha llegado)
    expect(compliance(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-07'], [1, 4], '2026-11-30', wed)).toEqual({
      pct: 100,
      done: 3,
      planned: 3,
    });
    expect(compliance(['2026-12-01'], [1, 4], '2026-11-30', wed).pct).toBe(33);
    expect(compliance(['2026-12-01'], [], '2026-11-30', wed).pct).toBeNull();
  });

  it('récords con la regla de la sesión (la primera vez no hay) y la curva de un ejercicio', () => {
    const s = (sessionId: string, date: string, weightKg: number | null, reps: number, key = 'drawn:bench_press'): DoneSet => ({
      sessionId,
      date,
      key,
      weightKg,
      reps,
    });
    const sets = [
      s('a', '2026-11-02', 60, 5),
      s('a', '2026-11-02', 65, 5), // primera sesión: sin récords aunque suba
      s('b', '2026-11-05', 70, 5), // peso
      s('b', '2026-11-05', 72.5, 3), // peso otra vez en la misma sesión
      s('c', '2026-11-09', 70, 10), // 1RM estimado (93,5 > 81,5)
      s('c', '2026-11-09', null, 8, 'drawn:pull_up'),
      s('d', '2026-11-12', null, 10, 'drawn:pull_up'), // repeticiones
    ];
    expect(records(sets).map((r) => [r.sessionId, r.kind, r.value])).toEqual([
      ['b', 'weight', 70],
      ['b', 'weight', 72.5],
      ['c', 'e1rm', 93.5],
      ['d', 'reps', 10],
    ]);
    expect(curve(sets.filter((x) => x.key === 'drawn:bench_press'))).toEqual([
      { date: '2026-11-02', sessionId: 'a', weightKg: 65, e1rm: 76, reps: null, seconds: null },
      { date: '2026-11-05', sessionId: 'b', weightKg: 72.5, e1rm: 81.5, reps: null, seconds: null },
      { date: '2026-11-09', sessionId: 'c', weightKg: 70, e1rm: 93.5, reps: null, seconds: null },
    ]);
  });

  it('por tiempo: récord de más tiempo aguantado y la curva con los segundos', () => {
    const t = (sessionId: string, seconds: number): DoneSet => ({ sessionId, date: `2026-11-0${sessionId === 'a' ? 2 : 5}`, key: 'drawn:plank', weightKg: null, reps: 0, seconds });
    const sets = [t('a', 40), t('a', 45), t('b', 44), t('b', 50)];
    expect(records(sets).map((r) => [r.sessionId, r.kind, r.value])).toEqual([['b', 'seconds', 50]]);
    expect(curve(sets).map((p) => p.seconds)).toEqual([45, 50]);
  });
});

describe('API del dashboard', () => {
  beforeEach(resetDb);

  const bench = (kg: number | null, reps: number, exerciseId = 'bench_press') => ({
    id: randomUUID(),
    kind: 'strength',
    source: 'drawn',
    exerciseId,
    targetSets: 1,
    targetRepsMin: reps,
    targetRepsMax: null,
    restS: 90,
    sets: [{ id: randomUUID(), done: true, weightKg: kg, reps }],
  });
  const session = (u: User, date: string, exercises: unknown[]) =>
    u.agent.put(`/api/training/sessions/${randomUUID()}`).send({ date, status: 'done', exercises }).expect(200);

  async function ana() {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    await ana.agent
      .put('/api/fitness/profile')
      .send({
        sex: 'female',
        birthDate: '1990-05-01',
        heightCm: 165,
        activity: 'moderate',
        units: 'metric',
        goal: 'lose',
        viewers: [],
        weightKg: 80,
      })
      .expect(200);
    const routine = {
      id: randomUUID(),
      name: 'Todo',
      items: [{ id: randomUUID(), kind: 'strength', source: 'drawn', exerciseId: 'bench_press', sets: 3, repsMin: 5 }],
    };
    // Plan de lunes y jueves
    await ana.agent
      .post('/api/training/plans')
      .send({ name: 'P', routines: [routine], days: { 1: routine.id, 4: routine.id } })
      .expect(201);
    return ana;
  }

  it('cumplimiento, racha, volumen con peso corporal, récords, comidas, esta semana y calendario', async () => {
    const u = await ana();
    const monday = weekStart(today());
    const w = (weeksAgo: number, day = 0) => addDays(monday, -7 * weeksAgo + day);
    await u.agent
      .post('/api/fitness/measurements')
      .send({ date: w(4), weightKg: 83, waistCm: 90 })
      .expect(201);
    await session(u, w(3), [bench(60, 5)]);
    await session(u, w(3, 3), [bench(60, 5)]);
    await session(u, w(2), [bench(70, 5)]); // récord de peso
    await session(u, w(1), [bench(70, 8)]); // récord de 1RM estimado
    await session(u, w(1, 3), [bench(null, 8, 'pull_up')]); // primera vez: sin récord
    for (const [d, kcal] of [
      [addDays(today(), -1), 1800],
      [addDays(today(), -2), 2200],
    ] as const)
      await u.agent
        .put(`/api/nutrition/entries/${randomUUID()}`)
        .send({ date: d, meal: 'dinner', kind: 'quick', name: 'Cena', kcal })
        .expect(200);
    await u.agent
      .put(`/api/nutrition/days/${addDays(today(), -1)}`)
      .send({ waterMl: 5000 })
      .expect(200);

    const { body } = await u.agent.get('/api/fitness/progress?range=4w').expect(200);
    expect(body).toMatchObject({ range: '4w', from: w(3), to: today(), weeks: 4, prev: { from: w(7), to: addDays(w(3), -1) } });

    // Semanas: 2 de 2, 1 de 2, 2 de 2 y la actual (lunes y, desde el jueves, también el jueves)
    const planned = 6 + ((new Date(`${today()}T12:00:00Z`).getUTCDay() || 7) >= 4 ? 2 : 1);
    const t = body.training;
    expect(t.plannedDays).toBe(2);
    expect(t.compliance).toEqual({ pct: Math.round((5 / planned) * 100), done: 5, planned });
    expect(t.streak).toMatchObject({ current: 1, best: 1 });
    expect(t.trainedDays).toBe(5);
    expect(t.prevTrainedDays).toBe(0);
    // 300 + 300 + 350 + 560 + 8 dominadas con el peso corporal de ese día (el pesaje de hace 4 semanas)
    expect(t.volumeKg).toBe(1510 + 8 * 83);
    expect(t.sets).toBe(5);
    expect(t.records.count).toBe(2);
    expect(t.records.latest.map((r: { kind: string }) => r.kind)).toEqual(['e1rm', 'weight']);
    expect(t.weeks.map((x: { days: number }) => x.days)).toEqual([2, 1, 2, 0]);
    expect(t.doneSets).toEqual(
      expect.arrayContaining([
        { source: 'drawn', exerciseId: 'bench_press', sets: 4 },
        { source: 'drawn', exerciseId: 'pull_up', sets: 1 },
      ]),
    );
    expect(t.exercises[0]).toEqual({ key: 'drawn:bench_press', sessions: 4 });

    expect(body.body.weightChange).toBeLessThan(0);
    expect(body.body.points.length).toBeGreaterThanOrEqual(1);

    const n = body.nutrition;
    expect(n).toMatchObject({ daysLogged: 2, prevDaysLogged: 0, streak: { current: 2, best: 2 } });
    expect(n.average.kcal).toBe(2000);
    expect(n.target.kcal).toBeGreaterThan(0);
    expect(n.water).toMatchObject({ avgMl: 5000, daysMet: 1 });

    expect(body.calendar.trained.map((x: { date: string }) => x.date)).toEqual([w(3), w(3, 3), w(2), w(1), w(1, 3)]);
    expect(body.calendar.trained[2].sessionId).toBe(t.records.latest[1].sessionId);
    expect(body.calendar.logged).toHaveLength(2);
    expect(body.thisWeek).toMatchObject({ from: monday, trainedDays: 0, plannedDays: 2, records: 0 });

    // Curva de un ejercicio en el período
    const curveRes = await u.agent.get('/api/fitness/progress/exercise?key=drawn:bench_press&range=4w').expect(200);
    expect(curveRes.body.points.map((p: { weightKg: number }) => p.weightKg)).toEqual([60, 60, 70, 70]);
    await u.agent.get('/api/fitness/progress/exercise?key=nada').expect(400);
  });

  it('sin datos responde vacío, y un período desconocido usa 3 meses', async () => {
    const { users } = await setupFamily(['beto']);
    const { body } = await users.beto!.agent.get('/api/fitness/progress?range=toString').expect(200);
    expect(body).toMatchObject({
      range: '3m',
      weeks: 13,
      units: null,
      body: { points: [], weightChange: null },
      training: { plannedDays: 0, compliance: { pct: null }, streak: { current: 0, best: 0 }, volumeKg: 0 },
      nutrition: { daysLogged: 0, average: null, target: null, streak: { current: 0, best: 0 } },
    });
  });

  it('primeros pasos: perfil, plan activo y alguna comida; los tutoriales de Bienestar se guardan', async () => {
    const u = await ana();
    expect((await u.agent.get('/api/fitness/first-steps').expect(200)).body).toEqual({ profile: true, plan: true, meal: false });
    await u.agent
      .put(`/api/nutrition/entries/${randomUUID()}`)
      .send({ date: today(), meal: 'dinner', kind: 'quick', name: 'Cena', kcal: 500 })
      .expect(200);
    expect((await u.agent.get('/api/fitness/first-steps')).body.meal).toBe(true);
    const { body } = await u.agent.put('/api/me/tutorials/wellness-profile').send({ state: 'progress', step: 3 }).expect(200);
    expect(body.user.tutorials['wellness-profile']).toEqual({ state: 'progress', step: 3 });
    await u.agent.put('/api/me/tutorials/wellness-otro').send({ state: 'done' }).expect(400);
  });

  it('modo sin números se guarda en los ajustes de la persona', async () => {
    const { users } = await setupFamily(['ana']);
    expect((await users.ana!.agent.get('/api/auth/me')).body.user.hideNumbers).toBe(false);
    const res = await users.ana!.agent.patch('/api/me/settings').send({ hideNumbers: true }).expect(200);
    expect(res.body.user.hideNumbers).toBe(true);
  });
});
