import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { weekStart } from '../src/lib/foods.js';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { challengesService } from '../src/services/challenges.service.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const today = () => todayIn('UTC');
const monday = () => weekStart(today());

const strength = (kg: number | null, reps: number, exerciseId = 'bench_press') => ({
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
const cardio = (minutes: number) => ({
  id: randomUUID(),
  kind: 'cardio',
  source: 'library',
  exerciseId: 'Running_Treadmill',
  targetSets: 1,
  targetRepsMin: null,
  targetRepsMax: null,
  restS: 60,
  sets: [{ id: randomUUID(), done: true, minutes }],
});
const session = async (u: User, date: string, exercises: unknown[] = [strength(60, 5)]) =>
  (await u.agent.put(`/api/training/sessions/${randomUUID()}`).send({ date, status: 'done', exercises }).expect(200)).body.session;
const profile = (u: User, extra: Record<string, unknown> = {}) =>
  u.agent
    .put('/api/fitness/profile')
    .send({
      sex: 'female',
      birthDate: '1990-05-01',
      heightCm: 165,
      activity: 'moderate',
      units: 'metric',
      goal: 'maintain',
      viewers: [],
      weightKg: 70,
      ...extra,
    })
    .expect(200);
const achievements = async (u: User) => (await u.agent.get('/api/fitness/achievements').expect(200)).body;
const keys = async (u: User) => (await achievements(u)).mine.map((a: { key: string }) => a.key);

describe('logros', () => {
  beforeEach(resetDb);

  it('primer entrenamiento, récord y racha de 4 semanas (una vez por racha); tarjeta y vistos', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    // Sin plan basta un día por semana: tres semanas cumplidas antes de esta
    const first = await session(ana, addDays(monday(), -21));
    await vi.waitFor(async () => expect(await keys(ana)).toEqual(['first_training']));
    await session(ana, addDays(monday(), -14), [strength(70, 5)]); // récord de peso
    await session(ana, addDays(monday(), -7));
    await vi.waitFor(async () => expect((await keys(ana)).some((k: string) => k.startsWith('record:'))).toBe(true));
    expect(await keys(ana)).not.toContain(expect.stringMatching(/^streak/));

    // Esta semana: 4 semanas seguidas
    await session(ana, today());
    const streakKey = `streak4:${addDays(monday(), -21)}`;
    await vi.waitFor(async () => expect(await keys(ana)).toContain(streakKey));
    // Otra sesión de la misma racha no lo repite
    await session(ana, today());
    await new Promise((r) => setTimeout(r, 300));
    expect((await keys(ana)).filter((k: string) => k.startsWith('streak'))).toEqual([streakKey]);
    const list = await achievements(ana);
    expect(list.mine.find((a: { key: string }) => a.key === streakKey)).toMatchObject({ kind: 'streak', data: { weeks: 4 }, seen: false });
    expect(list.mine.find((a: { kind: string }) => a.kind === 'record').data).toMatchObject({
      exercise: { es: 'Press de banca' },
      recordKind: 'weight',
    });
    expect(first.id).toBeTruthy();

    // La tarjeta de Progreso: el más reciente y cuántos más; al cerrarla quedan vistos
    const { body } = await ana.agent.get('/api/fitness/progress?range=4w').expect(200);
    expect(body.celebrate).toMatchObject({ latest: { kind: 'streak' }, more: 2 });
    await ana.agent.post('/api/fitness/achievements/seen').expect(204);
    expect((await ana.agent.get('/api/fitness/progress?range=4w')).body.celebrate).toBeNull();
  });

  it('30 días seguidos anotando; los del grupo solo de quien comparte su progreso', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const { ana, beto } = users as Record<string, User>;
    await profile(ana!, { shareMode: 'groups' });
    for (let i = 29; i >= 0; i--)
      await ana!.agent
        .put(`/api/nutrition/entries/${randomUUID()}`)
        .send({ date: addDays(today(), -i), meal: 'lunch', kind: 'quick', name: 'Almuerzo', kcal: 600 })
        .expect(200);
    await vi.waitFor(async () => expect(await keys(ana!)).toContain(`logging30:${addDays(today(), -29)}`));

    const seen = await achievements(beto!);
    expect(seen.group).toEqual([expect.objectContaining({ kind: 'logging', person: { id: ana!.user.id, nickname: 'ana' } })]);
    // Si deja de compartir, ya no se ve
    await profile(ana!, { shareMode: 'private' });
    expect((await achievements(beto!)).group).toEqual([]);
  });
});

describe('retos de grupo', () => {
  beforeEach(resetDb);

  const body = (extra: Record<string, unknown> = {}) => ({
    title: 'Diciembre activo',
    metric: 'training_days',
    target: 4,
    startsOn: addDays(today(), -6),
    endsOn: addDays(today(), 7),
    ...extra,
  });

  it('solo los líderes crean; validación, límite de 3 y suma de quienes participan', async () => {
    const { users, familyId } = await setupFamily(['ana', 'beto', 'caro']);
    const { ana, beto, caro } = users as Record<string, User>;
    const url = (id = randomUUID()) => `/api/families/${familyId}/challenges/${id}`;

    expect((await beto!.agent.put(url()).send(body()).expect(403)).body.error).toBe('NOT_LEADER');
    const bad = async (b: Record<string, unknown>) => (await ana!.agent.put(url()).send(body(b)).expect(400)).body.fields;
    expect(await bad({ endsOn: addDays(today(), -1) })).toEqual({ endsOn: 'CHALLENGE_ENDED' });
    expect(await bad({ startsOn: addDays(today(), 1), endsOn: today() })).toEqual({ endsOn: 'CHALLENGE_DATES' });
    expect(await bad({ endsOn: addDays(today(), 100) })).toEqual({ endsOn: 'CHALLENGE_TOO_LONG' });
    expect(await bad({ metric: 'kg' })).toEqual({ metric: 'CHALLENGE_METRIC_INVALID' });

    const id = randomUUID();
    await ana!.agent.put(url(id)).send(body()).expect(200);
    await session(ana!, addDays(today(), -2));
    await session(beto!, addDays(today(), -1));
    await session(beto!, today());
    await session(caro!, addDays(today(), -10)); // antes del reto: no cuenta

    let list = (await caro!.agent.get(`/api/families/${familyId}/challenges`).expect(200)).body;
    expect(list.canManage).toBe(false);
    expect(list.challenges[0]).toMatchObject({ id, status: 'active', total: 3, done: false, joined: true });
    expect(list.challenges[0].people.map((p: { nickname: string; amount: number }) => [p.nickname, p.amount])).toEqual([
      ['beto', 2],
      ['ana', 1],
      ['caro', 0],
    ]);

    // Beto se sale: su parte deja de contar
    list = (
      await beto!.agent
        .put(`${url(id)}/joined`)
        .send({ joined: false })
        .expect(200)
    ).body;
    expect(list.challenges[0]).toMatchObject({ total: 1, joined: false });

    for (let i = 0; i < 2; i++)
      await ana!.agent
        .put(url())
        .send(body({ title: `Otro ${i}` }))
        .expect(200);
    expect((await ana!.agent.put(url()).send(body()).expect(409)).body.error).toBe('CHALLENGE_LIMIT');
    await ana!.agent.delete(url(id)).expect(200);
    await beto!.agent.delete(url(randomUUID())).expect(403);

    const { users: others } = await setupFamily(['dani']);
    await others.dani!.agent.get(`/api/families/${familyId}/challenges`).expect(404);
  });

  it('cron: aviso a la mitad y al cumplirse, con el logro de cada participante', async () => {
    const { users, familyId } = await setupFamily(['ana', 'beto']);
    const { ana, beto } = users as Record<string, User>;
    const id = randomUUID();
    await ana!.agent
      .put(`/api/families/${familyId}/challenges/${id}`)
      .send(body({ title: 'Cardio', metric: 'cardio_minutes', target: 60 }))
      .expect(200);
    await session(beto!, today(), [cardio(30)]);
    expect(await challengesService.run()).toBe(1); // mitad
    expect(await challengesService.run()).toBe(0);
    await session(ana!, today(), [cardio(35)]);
    expect(await challengesService.run()).toBe(1); // cumplido
    expect(await challengesService.run()).toBe(0);
    for (const u of [ana!, beto!]) expect(await keys(u)).toContain(`challenge:${id}`);
    const list = (await ana!.agent.get(`/api/families/${familyId}/challenges`)).body;
    expect(list.challenges[0]).toMatchObject({ total: 65, done: true });
  });
});

describe('mi grupo y exportar', () => {
  beforeEach(resetDb);

  it('tabla del grupo: racha y cumplimiento de quien comparte; el cambio de peso solo con sus cifras', async () => {
    const { users } = await setupFamily(['ana', 'beto', 'caro']);
    const { ana, beto, caro } = users as Record<string, User>;
    await profile(beto!, { shareMode: 'groups' });
    await profile(caro!, { shareMode: 'groups', shareNumbers: true });
    await caro!.agent
      .post('/api/fitness/measurements')
      .send({ date: addDays(today(), -20), weightKg: 73 })
      .expect(201);
    await session(beto!, addDays(monday(), -7));
    await session(beto!, today());

    const { body } = await ana!.agent.get('/api/fitness/progress/group?range=4w').expect(200);
    const beto1 = body.people.find((p: { person: { nickname: string } }) => p.person.nickname === 'beto');
    const caro1 = body.people.find((p: { person: { nickname: string } }) => p.person.nickname === 'caro');
    expect(beto1).toMatchObject({ level: 'progress', streak: 2, trainedDays: 2, weightChange: null });
    expect(caro1.level).toBe('numbers');
    expect(caro1.weightChange).toBeLessThan(0);
  });

  it('exportar: sesiones, series, comidas con el nombre de la comida y días con agua', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    await profile(ana);
    await session(ana, today(), [strength(50, 8), cardio(20)]);
    await ana.agent
      .put(`/api/nutrition/entries/${randomUUID()}`)
      .send({ date: today(), meal: 'dinner', kind: 'quick', name: 'Sopa', kcal: 400, protein: 20, carbs: 40, fat: 10 })
      .expect(200);
    await ana.agent
      .put(`/api/nutrition/days/${addDays(today(), -1)}`)
      .send({ waterMl: 1500 })
      .expect(200);

    const { body } = await ana.agent.get('/api/fitness/progress/export?range=4w').expect(200);
    expect(body.sessions).toEqual([expect.objectContaining({ date: today(), status: 'done' })]);
    expect(body.sets.map((s: { exerciseId: string; kind: string; n: number }) => [s.exerciseId, s.kind, s.n])).toEqual([
      ['bench_press', 'strength', 1],
      ['Running_Treadmill', 'cardio', 1],
    ]);
    expect(body.meals).toEqual([expect.objectContaining({ meal: 'Cena', name: 'Sopa', kcal: 400 })]);
    expect(body.days).toEqual([
      expect.objectContaining({ date: addDays(today(), -1), waterMl: 1500, kcal: null }),
      expect.objectContaining({ date: today(), waterMl: 0, kcal: 400 }),
    ]);
    expect(body.measurements).toHaveLength(1);
  });
});
