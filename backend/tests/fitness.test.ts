import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { plusDays } from '../src/lib/fitness.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const PROFILE = {
  sex: 'male',
  birthDate: '1990-06-15',
  heightCm: 180,
  activity: 'moderate',
  units: 'metric',
  goal: 'lose',
  targetWeightKg: 75,
};

const me = async (u: User) => (await u.agent.get('/api/fitness/profile').expect(200)).body;
const save = (u: User, body: Record<string, unknown>) => u.agent.put('/api/fitness/profile').send({ ...PROFILE, ...body });

describe('bienestar: perfil físico', () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  it('crea el perfil con el primer peso y calcula calorías, macros y progreso', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const empty = await me(ana);
    expect(empty).toMatchObject({ profile: null, plan: null, weigh: null, measurements: [], habits: null });

    const body = (await save(ana, { weightKg: 80 }).expect(200)).body;
    expect(body.profile).toMatchObject({ goal: 'lose', targetWeightKg: 75, shareMode: 'private', weighEveryDays: 7, goalStartedOn: body.today, viewers: [] });
    expect(body.measurements).toEqual([expect.objectContaining({ date: body.today, weightKg: 80, trendKg: 80 })]);
    expect(body.plan.energy.formula).toBe('mifflin');
    expect(body.plan.energy.target).toMatchObject({ adjustPct: -20, source: 'pct', proteinG: 150 });
    expect(body.plan.progress).toMatchObject({ startKg: 80, targetKg: 75, pct: 0, remainingKg: 5 });
    // Ya se pesó hoy: el próximo pesaje es en 7 días
    expect(body.weigh).toEqual({ next: plusDays(body.today, 7), due: false });
  });

  it('valida la meta: dirección del objetivo, fecha futura y sin meta al mantener', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    expect((await save(ana, { weightKg: 80, targetWeightKg: 85 }).expect(400)).body).toEqual({ error: 'FITNESS_TARGET_DIRECTION', goal: 'lose' });
    expect((await save(ana, { weightKg: 80, goal: 'gain', targetWeightKg: 79 }).expect(400)).body.error).toBe('FITNESS_TARGET_DIRECTION');
    expect((await save(ana, { weightKg: 80, targetDate: '2020-01-01' }).expect(400)).body.error).toBe('FITNESS_TARGET_DATE_PAST');
    expect((await save(ana, { birthDate: '2099-01-01' }).expect(400)).body.error).toBe('FITNESS_BIRTH_INVALID');
    expect((await save(ana, { heightCm: 20 }).expect(400)).body.fields).toEqual({ heightCm: 'FITNESS_HEIGHT_INVALID' });
    const kept = (await save(ana, { weightKg: 80, goal: 'maintain', targetDate: '2099-01-01' }).expect(200)).body.profile;
    expect(kept).toMatchObject({ goal: 'maintain', targetWeightKg: null, targetDate: null });
  });

  it('el progreso vuelve a empezar solo al cambiar el objetivo o el peso meta', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const first = (await save(ana, { weightKg: 80 }).expect(200)).body;
    const old = plusDays(first.today, -14);
    // Medida vieja: el inicio del objetivo (hoy) no cambia al registrarla
    await ana.agent.post('/api/fitness/measurements').send({ date: old, weightKg: 82 }).expect(201);
    const again = (await save(ana, { activity: 'active' }).expect(200)).body;
    expect(again.profile.goalStartedOn).toBe(first.today);
    expect(again.plan.progress.startKg).toBeLessThan(82);
  });

  it('medidas: crear, reenviar sin duplicar, fecha ocupada, editar, borrar y % de grasa estimado', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    expect((await ana.agent.post('/api/fitness/measurements').send({ date: '2026-01-01', weightKg: 80 }).expect(400)).body.error).toBe(
      'FITNESS_PROFILE_REQUIRED',
    );
    const { today } = (await save(ana, {}).expect(200)).body;
    const id = '11111111-1111-4111-8111-111111111111';
    const yesterday = plusDays(today, -1);
    const add = (body: Record<string, unknown>) => ana.agent.post('/api/fitness/measurements').send(body);
    await add({ id, date: yesterday, weightKg: 81, waistCm: 90, neckCm: 40 }).expect(201);
    await add({ id, date: yesterday, weightKg: 81, waistCm: 90, neckCm: 40 }).expect(201);
    expect((await add({ date: yesterday, weightKg: 70 }).expect(409)).body.error).toBe('FITNESS_DATE_TAKEN');
    expect((await add({ date: plusDays(today, 1), weightKg: 70 }).expect(400)).body.error).toBe('FITNESS_DATE_FUTURE');
    expect((await add({ date: plusDays(today, -2) }).expect(400)).body.error).toBe('FITNESS_MEASUREMENT_EMPTY');

    let body = (await me(ana)) as { measurements: { id: string; estimatedFatPct: number }[]; plan: { bodyFat: unknown; energy: { formula: string } } };
    expect(body.measurements).toHaveLength(1);
    expect(body.measurements[0]!.estimatedFatPct).toBe(18.4);
    expect(body.plan.bodyFat).toEqual({ pct: 18.4, source: 'navy', date: null });
    expect(body.plan.energy.formula).toBe('katch');

    body = (await ana.agent.patch(`/api/fitness/measurements/${id}`).send({ bodyFatPct: 17 }).expect(200)).body;
    expect(body.plan.bodyFat).toEqual({ pct: 17, source: 'measured', date: yesterday });

    const { users: other } = await setupFamily(['beto']);
    await other.beto!.agent.patch(`/api/fitness/measurements/${id}`).send({ weightKg: 70 }).expect(404);
    await other.beto!.agent.delete(`/api/fitness/measurements/${id}`).expect(404);

    body = (await ana.agent.delete(`/api/fitness/measurements/${id}`).expect(200)).body;
    expect(body.measurements).toEqual([]);
  });

  it('modo hábitos: supervisados y menores no tienen metas de peso ni de calorías', async () => {
    const { users } = await setupFamily(['ana', 'nico', 'leo'], ['nico']);
    const nico = users.nico!;
    expect((await save(nico, { weightKg: 40 }).expect(400)).body).toEqual({ error: 'FITNESS_HABITS_ONLY', reason: 'supervised' });
    const body = (await save(nico, { weightKg: 40, goal: 'maintain' }).expect(200)).body;
    expect(body.habits).toBe('supervised');
    expect(body.plan.energy.target).toBeNull();
    expect(body.plan.progress).toBeNull();

    const minor = (await save(users.leo!, { birthDate: '2015-01-01', weightKg: 40, goal: 'gain', targetWeightKg: 45 }).expect(400)).body;
    expect(minor).toEqual({ error: 'FITNESS_HABITS_ONLY', reason: 'minor' });
    expect((await save(users.leo!, { birthDate: '2015-01-01', goal: 'maintain', adjustPct: 10 }).expect(400)).body.error).toBe('FITNESS_HABITS_ONLY');
  });

  it('compartir: privado, con mis grupos (con o sin cifras) o con personas elegidas', async () => {
    const { users } = await setupFamily(['ana', 'beto', 'caro']);
    const { users: outside } = await setupFamily(['dani']);
    const [ana, beto, caro, dani] = [users.ana!, users.beto!, users.caro!, outside.dani!];
    await save(ana, { weightKg: 80 }).expect(200);
    expect((await beto.agent.get('/api/fitness/people').expect(200)).body.people).toEqual([]);
    await beto.agent.get(`/api/fitness/people/${ana.user.id}`).expect(404);

    // Con mis grupos, solo el progreso
    const contacts = (await me(ana)).contacts.map((c: { nickname: string }) => c.nickname);
    expect(contacts).toEqual(['beto', 'caro']);
    await save(ana, { shareMode: 'groups' }).expect(200);
    const people = (await beto.agent.get('/api/fitness/people').expect(200)).body.people;
    expect(people).toEqual([
      expect.objectContaining({ nickname: 'ana', level: 'progress', goal: 'lose', progress: { pct: 0, reached: false }, direction: 'steady' }),
    ]);
    const view = (await beto.agent.get(`/api/fitness/people/${ana.user.id}`).expect(200)).body;
    expect(view.person.level).toBe('progress');
    expect(view.measurements).toBeUndefined();
    expect(view.plan).toBeUndefined();
    expect(view.heightCm).toBeUndefined();
    await dani.agent.get(`/api/fitness/people/${ana.user.id}`).expect(404);

    // Personas elegidas, con cifras (las calorías nunca se comparten)
    expect((await save(ana, { shareMode: 'members', viewers: [] }).expect(400)).body.error).toBe('FITNESS_VIEWERS_REQUIRED');
    expect((await save(ana, { shareMode: 'members', viewers: [dani.user.id] }).expect(400)).body.error).toBe('FITNESS_VIEWER_INVALID');
    await save(ana, { shareMode: 'members', shareNumbers: true, viewers: [caro.user.id] }).expect(200);
    expect((await beto.agent.get('/api/fitness/people')).body.people).toEqual([]);
    const caroView = (await caro.agent.get(`/api/fitness/people/${ana.user.id}`).expect(200)).body;
    expect(caroView.person.level).toBe('numbers');
    expect(caroView.measurements[0].weightKg).toBe(80);
    expect(caroView.heightCm).toBeGreaterThan(0);
    expect(caroView.plan.energy).toBeNull();
    expect((await me(ana)).profile.viewers).toEqual([caro.user.id]);

    // Volver a privado borra a las personas elegidas
    await save(ana, { shareMode: 'private', viewers: [caro.user.id] }).expect(200);
    expect((await me(ana)).profile.viewers).toEqual([]);
    expect((await caro.agent.get('/api/fitness/people')).body.people).toEqual([]);
  });

  it('los líderes ven lo básico de los supervisados aunque no lo compartan', async () => {
    const { users } = await setupFamily(['ana', 'beto', 'nico'], ['nico']);
    await save(users.nico!, { weightKg: 40, goal: 'maintain' }).expect(200);
    const people = (await users.ana!.agent.get('/api/fitness/people').expect(200)).body.people;
    expect(people).toEqual([expect.objectContaining({ nickname: 'nico', level: 'progress', goal: 'maintain', progress: null })]);
    const view = (await users.ana!.agent.get(`/api/fitness/people/${users.nico!.user.id}`).expect(200)).body;
    expect(view).toMatchObject({ habits: 'supervised', person: { level: 'progress' } });
    expect((await users.beto!.agent.get('/api/fitness/people')).body.people).toEqual([]);
  });
});
