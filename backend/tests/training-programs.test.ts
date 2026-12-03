import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { settleBackground } from '../src/lib/background.js';
import { DRAWN_EXERCISES } from '../src/lib/drawn-exercises.js';
import { HOME_EQUIPMENT } from '../src/lib/training.js';
import { PROGRAMS, PROGRAM_TEMPLATES, buildProgram, programExerciseIds } from '../src/lib/programs.js';
import { nextWeekday, trainingCalendar } from '../src/services/training-calendar.service.js';
import { connect, fakeGoogle } from './google-fake.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const drawn = new Map(DRAWN_EXERCISES.map((e) => [e.id, e]));

describe('programas para empezar (lib/programs.ts)', () => {
  it('todos los ejercicios existen; los de casa se hacen con el equipo de casa', () => {
    for (const id of programExerciseIds()) expect(drawn.has(id), id).toBe(true);
    for (const p of Object.values(PROGRAM_TEMPLATES)) {
      for (const r of p.routines) {
        for (const slot of r.slots)
          expect(
            drawn.get(slot.home)!.equipment.every((q) => HOME_EQUIPMENT.includes(q)),
            slot.home,
          ).toBe(true);
      }
    }
  });

  it('arma rutinas, días y repeticiones según lugar y objetivo', () => {
    let n = 0;
    const id = () => `id-${++n}`;
    const ul = buildProgram('upper_lower', 'home', 'gain_dirty', 'es', id);
    expect(ul.name).toBe('Torso y pierna');
    expect(ul.routines.map((r) => r.name)).toEqual(['Torso A', 'Pierna A', 'Torso B', 'Pierna B']);
    expect(Object.values(ul.days).filter(Boolean)).toHaveLength(4);
    expect(ul.days[3]).toBeNull();
    expect(ul.routines[0]!.items[0]).toMatchObject({ exerciseId: 'dumbbell_bench_press', sets: 4, repsMin: 5, repsMax: 8, restS: 120 });
    const first = buildProgram('first_time', 'gym', 'lose', 'en', id);
    expect(first.routines[0]!.name).toBe('Full body A');
    expect(first.routines.flatMap((r) => r.items).every((i) => i.repsMin === 10 && i.repsMax === 12)).toBe(true);
    expect(buildProgram('recovery', 'gym', 'keep', 'es', id).ramp).toBe(true);
    expect(Object.values(buildProgram('ppl6', 'gym', 'keep', 'es', id).days).filter(Boolean)).toHaveLength(6);
    expect(PROGRAMS).toHaveLength(5);
  });

  it('próximo día de la semana', () => {
    // 2026-12-01 es martes
    expect([nextWeekday('2026-12-01', 2), nextWeekday('2026-12-01', 1), nextWeekday('2026-12-01', 7)]).toEqual([
      '2026-12-01',
      '2026-12-07',
      '2026-12-06',
    ]);
  });
});

describe('programas, compartir y recordatorios (API)', () => {
  beforeEach(resetDb);
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const apply = (u: User, body: Record<string, unknown>) => u.agent.post('/api/training/programs').send(body);
  const profile = (u: User, body: Record<string, unknown> = {}) =>
    u.agent
      .put('/api/fitness/profile')
      .send({
        sex: 'female',
        birthDate: '1990-05-01',
        heightCm: 165,
        activity: 'moderate',
        units: 'metric',
        goal: 'gain',
        targetWeightKg: 65,
        shareMode: 'private',
        shareNumbers: false,
        weighEveryDays: 7,
        viewers: [],
        weightKg: 60,
        ...body,
      })
      .expect(200);

  it('aplicar un programa: plan activo, recuperación con rampa y calorías del perfil', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    await profile(ana);
    const id = randomUUID();
    const res = (await apply(ana, { id, program: 'recovery', place: 'gym', goal: 'lose', adjustCalories: true }).expect(201)).body;
    expect(res.plan).toMatchObject({ id, name: 'Recuperación', active: true, program: 'recovery', place: 'gym' });
    expect(res.plan.rampStart).not.toBeNull();
    // Cambió de ganar a perder: se quita la meta de peso anterior
    expect(res.profile).toEqual({ applied: true, goal: 'lose', adjustPct: -20, targetCleared: true });
    const me = (await ana.agent.get('/api/fitness/profile')).body.profile;
    expect(me).toMatchObject({ goal: 'lose', adjustPct: -20, targetWeightKg: null });
    // Reenviar no duplica; otro igual se numera y queda activo
    await apply(ana, { id, program: 'recovery', place: 'gym', goal: 'lose' }).expect(201);
    const again = (await apply(ana, { program: 'recovery', place: 'home', goal: 'keep' }).expect(201)).body;
    expect(again.plan).toMatchObject({ name: 'Recuperación (2)', active: true });
    expect(again.profile).toBeNull();
    const list = (await ana.agent.get('/api/training/plans')).body.plans;
    expect(list.filter((p: { active: boolean }) => p.active)).toHaveLength(1);
  });

  it('sin perfil no cambia calorías; en modo hábitos no hay "ganar peso sucio" ni cambio de calorías', async () => {
    const { users } = await setupFamily(['ana', 'nico'], ['nico']);
    const [ana, nico] = [users.ana!, users.nico!];
    const res = (await apply(ana, { program: 'first_time', place: 'home', goal: 'gain_clean', adjustCalories: true }).expect(201)).body;
    expect(res.profile).toEqual({ applied: false, reason: 'no_profile' });
    expect((await apply(nico, { program: 'first_time', place: 'home', goal: 'gain_dirty' }).expect(403)).body).toMatchObject({
      error: 'TRAINING_GOAL_NOT_ALLOWED',
      reason: 'supervised',
    });
    await profile(nico, { goal: 'maintain', targetWeightKg: null, birthDate: '2012-01-01' });
    const ok = (await apply(nico, { program: 'first_time', place: 'home', goal: 'lose', adjustCalories: true }).expect(201)).body;
    expect(ok.profile).toEqual({ applied: false, reason: 'habits' });
    expect((await apply(ana, { program: 'yoga', place: 'home', goal: 'keep' }).expect(400)).body.fields).toEqual({
      program: 'TRAINING_PROGRAM_INVALID',
    });
  });

  it('compartir y copiar: solo personas de mis grupos; los propios no compartidos se quitan', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const { users: other } = await setupFamily(['dani']);
    const [ana, beto, dani] = [users.ana!, users.beto!, other.dani!];
    const secret = (
      await ana.agent
        .post('/api/exercises/custom')
        .send({ name: 'Secreto', primary: ['chest'] })
        .expect(201)
    ).body.exercise.id;
    const routine = {
      id: randomUUID(),
      name: 'A',
      items: [
        { id: randomUUID(), kind: 'strength', source: 'drawn', exerciseId: 'squat', sets: 3, repsMin: 10 },
        { id: randomUUID(), kind: 'strength', source: 'custom', exerciseId: secret, sets: 3, repsMin: 10 },
      ],
    };
    const plan = (
      await ana.agent
        .post('/api/training/plans')
        .send({ name: 'Fuerza', shared: true, routines: [routine], days: { 1: routine.id } })
        .expect(201)
    ).body.plan;
    await ana.agent.post('/api/training/plans').send({ name: 'Privado', routines: [] }).expect(201);

    const seen = (await beto.agent.get('/api/training/shared').expect(200)).body.plans;
    expect(seen.map((p: { name: string }) => p.name)).toEqual(['Fuerza']);
    expect(seen[0]).toMatchObject({ owner: { nickname: 'ana' }, active: false });
    expect((await dani.agent.get('/api/training/shared').expect(200)).body.plans).toEqual([]);
    await dani.agent.post(`/api/training/plans/${plan.id}/copy`).expect(404);

    const copied = (await beto.agent.post(`/api/training/plans/${plan.id}/copy`).expect(201)).body;
    expect(copied.skipped).toBe(1);
    expect(copied.plan).toMatchObject({ name: 'Fuerza (de ana)', shared: false, active: true });
    expect(copied.plan.routines[0].items).toHaveLength(1);
    expect(copied.plan.routines[0].id).not.toBe(routine.id);
    expect(copied.plan.days[1]).toBe(copied.plan.routines[0].id);
    // Lo que cambia la copia no toca el original
    await beto.agent.put(`/api/training/plans/${copied.plan.id}`).send({ name: 'Mía', routines: [] }).expect(200);
    expect((await ana.agent.get(`/api/training/plans/${plan.id}`)).body.plan.routines).toHaveLength(1);
  });

  it('recordatorios: un evento semanal de todo el día por día de entrenamiento, aviso la víspera', async () => {
    vi.spyOn(env.google, 'clientId', 'get').mockReturnValue('client-id');
    vi.spyOn(env.google, 'clientSecret', 'get').mockReturnValue('client-secret');
    const g = fakeGoogle();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T18:00:00Z'));
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    expect((await ana.agent.get('/api/training/settings').expect(200)).body).toMatchObject({ calendar: false, reminderHour: 20 });
    await connect(ana);
    await apply(ana, { program: 'upper_lower', place: 'gym', goal: 'keep' }).expect(201);
    await settleBackground();
    expect(g.events.size).toBe(0);

    const settings = (await ana.agent.put('/api/training/settings').send({ calendar: true, reminderHour: 19 }).expect(200)).body;
    expect(settings).toMatchObject({ calendar: true, reminderHour: 19, google: { connected: true } });
    await settleBackground();
    const events = [...g.events.values()] as {
      summary: string;
      start: { date: string };
      end: { date: string };
      recurrence: string[];
      reminders: { overrides: { minutes: number }[] };
      description: string;
    }[];
    expect(events.map((e) => e.summary).sort()).toEqual(['🏋️ Pierna A', '🏋️ Pierna B', '🏋️ Torso A', '🏋️ Torso B']);
    const torsoA = events.find((e) => e.summary === '🏋️ Torso A')!;
    expect(torsoA).toMatchObject({
      start: { date: '2026-12-07' },
      end: { date: '2026-12-08' },
      recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO'],
    });
    expect(torsoA.reminders.overrides[0]!.minutes).toBe(5 * 60);
    expect(torsoA.description).toContain('• Press de banca: 4 × 8-12');
    expect(events.find((e) => e.summary === '🏋️ Pierna A')!.start.date).toBe('2026-12-01');

    // Sin cambios no se llama a Google
    const calls = g.calls.length;
    await trainingCalendar.sync(ana.user.id);
    expect(g.calls.length).toBe(calls);

    // Terminar el entrenamiento de hoy (martes, Pierna A): solo esa fecha queda "✓ Pierna A"; editarla no vuelve a llamar
    const plan = (await ana.agent.get('/api/training/plans')).body.plans[0];
    const piernaA = [...g.events.entries()].find(([, e]) => (e as { summary: string }).summary === '🏋️ Pierna A')![0];
    const session = { planId: plan.id, date: '2026-12-01', status: 'done', exercises: [] };
    const sid = '6f1c2b1e-3d4a-4c5b-8e9f-0a1b2c3d4e5f';
    await ana.agent.put(`/api/training/sessions/${sid}`).send(session).expect(200);
    await settleBackground();
    const marked = g.calls.filter((c) => c.method === 'PUT' && c.url.endsWith(`/events/${piernaA}_20261201`));
    expect(marked).toHaveLength(1);
    expect(marked[0]!.body).toMatchObject({ summary: '✓ Pierna A', start: { date: '2026-12-01' }, end: { date: '2026-12-02' } });
    expect(marked[0]!.body).not.toHaveProperty('recurrence');
    await ana.agent.put(`/api/training/sessions/${sid}`).send(session).expect(200);
    await settleBackground();
    expect(g.calls.filter((c) => c.url.endsWith(`_20261201`))).toHaveLength(1);

    // Otro plan activo con menos días: sobra un evento; apagar los borra todos
    await apply(ana, { program: 'ppl3', place: 'gym', goal: 'keep' }).expect(201);
    await settleBackground();
    expect([...g.events.values()].map((e) => (e as { summary: string }).summary).sort()).toEqual(['🏋️ Empuje', '🏋️ Pierna', '🏋️ Tirón']);
    await ana.agent.put('/api/training/settings').send({ calendar: false, reminderHour: 19 }).expect(200);
    await settleBackground();
    expect(g.events.size).toBe(0);
  });
});
