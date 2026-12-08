import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import { env } from '../src/config/env.js';
import { settleBackground } from '../src/lib/background.js';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { waterExpected, wellnessPushService } from '../src/services/wellness-push.service.js';
import { api, resetDb, setupFamily, type User } from './helpers.js';

vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn() } }));
const send = vi.mocked(webpush.sendNotification);
const keys = env.vapid as { publicKey?: string; privateKey?: string };

/** Avisos recibidos: endpoint, título, texto, botones y qué hace cada uno */
const pushed = () =>
  send.mock.calls.map(([sub, payload]) => ({ endpoint: sub.endpoint as string, ...JSON.parse(String(payload)).notification }));
const titles = () => pushed().map((n) => n.title);

const today = () => todayIn('UTC');
const at = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, '0')}:10:00Z`);
const run = (date: string, hour: number) => wellnessPushService.run(at(date, hour));

const profile = (u: User, over: Record<string, unknown> = {}) =>
  u.agent
    .put('/api/fitness/profile')
    .send({
      sex: 'male',
      birthDate: '1990-05-01',
      heightCm: 178,
      activity: 'moderate',
      units: 'metric',
      goal: 'maintain',
      viewers: [],
      weightKg: 80,
      ...over,
    })
    .expect(200);

/** Usuarios en UTC, con un dispositivo y sin horas de silencio */
async function family(names = ['ana', 'beto']) {
  const f = await setupFamily(names);
  for (const u of Object.values(f.users)) {
    await u.agent.patch('/api/me/settings').send({ quietStart: 0, quietEnd: 0 }).expect(200);
    await u.agent
      .put('/api/push/devices')
      .send({
        endpoint: `https://push.example.com/${u.user.nickname}`,
        keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
        label: 'Chrome',
      })
      .expect(200);
  }
  return f;
}

describe('avisos push de Bienestar', () => {
  beforeAll(() => {
    keys.publicKey = 'BPublicKeyForTests';
    keys.privateKey = 'private';
  });
  beforeEach(async () => {
    await resetDb();
    send.mockReset();
    send.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  });
  afterEach(() => vi.restoreAllMocks());

  it('agua esperada: nada a las 9:00, la mitad a las 15:00 y todo a las 21:00', () => {
    expect(waterExpected(2800, 9)).toBe(0);
    expect(waterExpected(2800, 15)).toBe(1400);
    expect(waterExpected(2000, 21)).toBe(2000);
    expect(waterExpected(2000, 23)).toBe(2000);
  });

  it('entrenamiento del día a su hora con "Empezar rutina", una sola vez; y nada si ya entrenó', async () => {
    const { users } = await family(['ana']);
    const ana = users.ana!;
    await ana.agent.patch('/api/me/settings').send({ trainingPushHour: 6, pushWeigh: false, pushWater: false }).expect(200);
    const weekday = new Date(`${today()}T12:00:00Z`).getUTCDay() || 7;
    const routine = {
      id: randomUUID(),
      name: 'Día A: Torso',
      items: [{ id: randomUUID(), kind: 'strength', source: 'drawn', exerciseId: 'bench_press', sets: 3, repsMin: 10 }],
    };
    await ana.agent
      .post('/api/training/plans')
      .send({ name: 'P', routines: [routine], days: { [weekday]: routine.id } })
      .expect(201);

    await run(today(), 5);
    expect(send).not.toHaveBeenCalled();
    await run(today(), 6);
    await run(today(), 7);
    expect(pushed()).toEqual([
      expect.objectContaining({
        title: 'Hoy toca: Día A: Torso',
        body: '1 ejercicios. Toca para empezar cuando quieras.',
        actions: [
          { action: 'start', title: 'Empezar rutina' },
          { action: 'snooze', title: 'Recordarme en 1 hora' },
        ],
        data: {
          onActionClick: expect.objectContaining({
            default: { operation: 'navigateLastFocusedOrOpen', url: '/bienestar/entrenamiento' },
            start: { operation: 'navigateLastFocusedOrOpen', url: '/bienestar/entrenamiento?empezar=1' },
          }),
        },
      }),
    ]);

    // Ya entrenó hoy: aunque se borre el registro de lo enviado, no vuelve a avisar
    await ana.agent.put(`/api/training/sessions/${randomUUID()}`).send({ date: today(), status: 'done', exercises: [] }).expect(200);
    const { db } = await import('../src/config/database.js');
    await db().query('DELETE FROM wellness_push_log');
    send.mockClear();
    await run(today(), 6);
    expect(send).not.toHaveBeenCalled();
  });

  it('agua solo si va atrasada, con "+ Vaso" que anota sin abrir la app; comidas a las 21:00 y proteína a las 17:00', async () => {
    const { users } = await family(['ana']);
    const ana = users.ana!;
    await profile(ana);
    await ana.agent.patch('/api/me/settings').send({ pushTraining: false, pushWeigh: false }).expect(200);

    await run(today(), 15);
    const [water] = pushed();
    expect(water).toMatchObject({ title: 'Toca tomar agua 💧', body: 'Llevas 0 L de 2,8 L.', tag: 'water' });
    expect(water.actions).toEqual([{ action: 'water', title: '+ Vaso 250 ml' }]);
    // El botón llega desde el service worker, sin sesión
    await api().get(water.data.onActionClick.water.url).expect(204);
    await api().get(water.data.onActionClick.water.url).expect(404);
    expect((await ana.agent.get(`/api/nutrition/days/${today()}`)).body.water.ml).toBe(250);

    // A las 17:00 lleva 2000 ml (esperado 1870): sin aviso de agua, pero sí de proteína (0 g)
    await ana.agent.put(`/api/nutrition/days/${today()}`).send({ waterMl: 2000 }).expect(200);
    send.mockClear();
    await run(today(), 17);
    expect(titles()).toEqual(['Te falta proteína hoy']);
    expect(pushed()[0].body).toMatch(/^Llevas 0 de \d+ g\./);

    send.mockClear();
    await run(today(), 21);
    expect(titles()).toEqual(['¿Anotaste tus comidas de hoy?']);
    // Con "Terminé por hoy" no avisa (otro día)
    await ana.agent.put(`/api/nutrition/days/${today()}`).send({ closed: true }).expect(200);
    send.mockClear();
    await run(today(), 22);
    expect(send).not.toHaveBeenCalled();
  });

  it('en horas de silencio los avisos que ya no sirven se descartan (no se guardan para la mañana)', async () => {
    const { users } = await family(['ana']);
    const ana = users.ana!;
    await ana.agent.patch('/api/me/settings').send({ quietStart: 20, quietEnd: 7, pushTraining: false, pushWeigh: false }).expect(200);
    await run(today(), 21);
    expect(send).not.toHaveBeenCalled();
    const { db } = await import('../src/config/database.js');
    expect((await db().query('SELECT * FROM push_queue')).rows).toEqual([]);
  });

  it('comida familiar: push a quien comió, con "Anotar 1 porción" que anota sin abrir la app', async () => {
    const { users } = await family(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const recipe = (
      await ana.agent
        .post('/api/recipes')
        .send({ name: 'Ajiaco', mode: 'totals', servings: 4, shared: false, kcal: 400, protein: 25, carbs: 45, fat: 12 })
        .expect(201)
    ).body.recipe;
    await ana.agent
      .post('/api/nutrition/shares')
      .send({ date: today(), meal: 'lunch', recipeId: recipe.id, to: [beto.user.id] })
      .expect(204);
    await settleBackground();
    const [n] = pushed();
    expect(n).toMatchObject({
      endpoint: 'https://push.example.com/beto',
      title: 'ana anotó Ajiaco',
      body: '¿Cuánto comiste? Toca para anotar tu porción.',
      actions: [{ action: 'share', title: 'Anotar 1 porción' }],
    });
    expect(n.data.onActionClick.default.url).toBe(`/bienestar/nutricion?fecha=${today()}`);
    await api().get(n.data.onActionClick.share.url).expect(204);
    const day = (await beto.agent.get(`/api/nutrition/days/${today()}`)).body;
    expect(day.shares).toEqual([]);
    expect(day.entries).toEqual([expect.objectContaining({ name: 'Ajiaco', amount: 1, unit: 'serving', kcal: 400 })]);
  });

  it('récord: a la persona con la cifra y al grupo sin cifras si comparte su progreso; meta de peso una vez', async () => {
    const { users } = await family(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    await profile(ana, { shareMode: 'groups' });
    const session = (kg: number) => ({
      date: today(),
      status: 'done',
      exercises: [
        {
          id: randomUUID(),
          kind: 'strength',
          source: 'drawn',
          exerciseId: 'bench_press',
          targetSets: 1,
          targetRepsMin: 5,
          targetRepsMax: 5,
          restS: 90,
          sets: [{ id: randomUUID(), done: true, weightKg: kg, reps: 5 }],
        },
      ],
    });
    await ana.agent.put(`/api/training/sessions/${randomUUID()}`).send(session(60)).expect(200);
    await settleBackground();
    // La primera sesión no tiene récord, pero sí el logro del primer entrenamiento (solo a ella)
    expect(titles()).toEqual(['💪 ¡Primer entrenamiento!']);
    send.mockClear();
    const id = randomUUID();
    await ana.agent.put(`/api/training/sessions/${id}`).send(session(70)).expect(200);
    await settleBackground();
    const byEndpoint = Object.fromEntries(pushed().map((n) => [n.endpoint.split('/').pop(), n]));
    expect(byEndpoint.ana).toMatchObject({ title: '🏆 ¡Nuevo récord!', body: expect.stringMatching(/: 70 kg$/) });
    expect(byEndpoint.ana.data.onActionClick.default.url).toBe(`/bienestar/entrenamiento/historial/${id}`);
    expect(byEndpoint.beto).toMatchObject({ title: '🏆 ana hizo un récord', body: expect.stringMatching(/^En .+\. ¡Felicítalo!$/) });
    // Editar la misma sesión no lo repite
    send.mockClear();
    await ana.agent.put(`/api/training/sessions/${id}`).send(session(70)).expect(200);
    await settleBackground();
    expect(send).not.toHaveBeenCalled();

    // Beto apaga las celebraciones del grupo
    await beto.agent.patch('/api/me/settings').send({ pushGroupCelebrations: false }).expect(200);
    await wellnessPushService.goal(ana.user.id, '2026-12-01:75');
    await wellnessPushService.goal(ana.user.id, '2026-12-01:75');
    expect(titles()).toEqual(['🎯 ¡Llegaste a tu meta de peso!']);
  });

  it('resumen del domingo: entrenamientos contra el plan y promedio de calorías; preferencias en el perfil', async () => {
    const { users } = await family(['ana']);
    const ana = users.ana!;
    await profile(ana);
    const settings = await ana.agent
      .patch('/api/me/settings')
      .send({ pushTraining: false, pushWeigh: false, pushWater: false, pushMeals: false, pushProtein: false })
      .expect(200);
    expect(settings.body.user.wellnessPush).toMatchObject({ training: false, weekSummary: true, celebrations: true, trainingHour: 7 });
    // El domingo más reciente (hoy incluido)
    const sunday = addDays(today(), -new Date(`${today()}T12:00:00Z`).getUTCDay());
    await ana.agent
      .put(`/api/nutrition/entries/${randomUUID()}`)
      .send({ date: sunday, meal: 'lunch', kind: 'quick', name: 'Almuerzo', kcal: 1800 })
      .expect(200);
    await ana.agent.put(`/api/training/sessions/${randomUUID()}`).send({ date: sunday, status: 'done', exercises: [] }).expect(200);
    await settleBackground();
    send.mockClear(); // el aviso del primer entrenamiento
    await run(sunday, 17);
    expect(send).not.toHaveBeenCalled();
    await run(sunday, 18);
    expect(pushed()).toEqual([expect.objectContaining({ title: 'Tu semana', body: '1 entrenamientos · 1800 kcal de promedio por día' })]);

    // Modo sin números: días anotados en lugar de calorías, y la proteína sin cifras
    await ana.agent.patch('/api/me/settings').send({ hideNumbers: true }).expect(200);
    const { db } = await import('../src/config/database.js');
    await db().query('DELETE FROM wellness_push_log');
    send.mockClear();
    await run(sunday, 18);
    expect(pushed()[0].body).toBe('1 entrenamientos · comidas anotadas 1 días');
    await ana.agent.patch('/api/me/settings').send({ pushProtein: true, pushWeekSummary: false }).expect(200);
    send.mockClear();
    await run(today(), 17);
    expect(pushed()).toEqual([
      expect.objectContaining({
        title: 'Te falta proteína hoy',
        body: 'Vas por debajo de la mitad. Una porción en la cena te acerca a la meta.',
      }),
    ]);
  });
});
