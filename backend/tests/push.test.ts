import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import { db } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { settleBackground } from '../src/lib/background.js';
import { inQuiet, toPayload } from '../src/lib/push.js';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { nextLocalHour, pushService } from '../src/services/push.service.js';
import { api, createList, resetDb, setupFamily, type User } from './helpers.js';

vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn() } }));
const send = vi.mocked(webpush.sendNotification);
const keys = env.vapid as { publicKey?: string; privateKey?: string };

/** Lo que llegó a cada endpoint: la notificación que muestra el service worker */
const pushed = () => send.mock.calls.map(([sub, payload]) => ({ endpoint: sub.endpoint, ...JSON.parse(String(payload)).notification }));

const device = (u: User, endpoint = `https://push.example.com/${u.user.nickname}`) =>
  u.agent.put('/api/push/devices').send({ endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }, label: 'Chrome en Android' });

/** Ana en UTC, sin horas de silencio salvo que la prueba las ponga */
async function family() {
  const f = await setupFamily(['ana', 'beto']);
  for (const u of Object.values(f.users)) await u.agent.patch('/api/me/settings').send({ quietStart: 0, quietEnd: 0 }).expect(200);
  return f;
}

describe('notificaciones push', () => {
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

  it('cálculos: horas de silencio (cruzando la medianoche), próxima hora local y forma del aviso', () => {
    expect([22, 23, 0, 6].every((h) => inQuiet(h, 22, 7))).toBe(true);
    expect([7, 12, 21].some((h) => inQuiet(h, 22, 7))).toBe(false);
    expect(inQuiet(3, 0, 0)).toBe(false);
    expect(inQuiet(14, 13, 15)).toBe(true);
    expect(nextLocalHour(new Date('2026-12-03T23:30:00Z'), 'UTC', 7).toISOString()).toBe('2026-12-04T07:00:00.000Z');
    // 7:00 en Los Ángeles (UTC-8) = 15:00 UTC
    expect(nextLocalHour(new Date('2026-12-03T23:30:00Z'), 'America/Los_Angeles', 7).toISOString()).toBe('2026-12-04T15:00:00.000Z');

    const p = toPayload(
      { type: 'reminders', title: 'T', body: 'B', url: '/listas/1', tag: 'task-1' },
      [{ action: 'snooze', title: 'Recordarme en 1 hora', operation: 'sendRequest', url: '/api/push/act/x' }],
      'es',
    );
    expect(p.notification).toMatchObject({
      title: 'T',
      body: 'B',
      tag: 'task-1',
      renotify: true,
      actions: [{ action: 'snooze', title: 'Recordarme en 1 hora' }],
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: '/listas/1' },
          snooze: { operation: 'sendRequest', url: '/api/push/act/x' },
        },
      },
    });
  });

  it('dispositivos: activar, mover un navegador de cuenta, quitar; prueba y bajas del servicio', async () => {
    const { users } = await family();
    const [ana, beto] = [users.ana!, users.beto!];
    expect((await ana.agent.get('/api/push/config').expect(200)).body).toEqual({ enabled: true, publicKey: 'BPublicKeyForTests' });
    await ana.agent
      .put('/api/push/devices')
      .send({ endpoint: 'http://inseguro.com/x', keys: { p256dh: 'p', auth: 'a' }, label: 'x' })
      .expect(400);

    const devices = (await device(ana).expect(200)).body.devices;
    expect(devices).toEqual([expect.objectContaining({ label: 'Chrome en Android', endpoint: 'https://push.example.com/ana' })]);
    // El mismo navegador con otra cuenta: el dispositivo pasa a Beto
    await device(beto, 'https://push.example.com/ana').expect(200);
    expect((await ana.agent.get('/api/push/devices')).body.devices).toEqual([]);
    await device(ana, 'https://push.example.com/ana-2').expect(200);

    expect((await ana.agent.post('/api/push/test').send({ locale: 'es' }).expect(200)).body).toEqual({ sent: 1 });
    expect(pushed()).toEqual([expect.objectContaining({ endpoint: 'https://push.example.com/ana-2', title: 'Our House' })]);

    // El servicio dice que la suscripción ya no existe: se borra
    send.mockRejectedValueOnce(Object.assign(new Error('Gone'), { statusCode: 410 }));
    expect((await ana.agent.post('/api/push/test').send({}).expect(200)).body).toEqual({ sent: 0 });
    expect((await ana.agent.get('/api/push/devices')).body.devices).toEqual([]);

    const id = (await beto.agent.get('/api/push/devices')).body.devices[0].id;
    await ana.agent.delete(`/api/push/devices/${id}`).expect(200);
    expect((await beto.agent.get('/api/push/devices')).body.devices).toHaveLength(1);
    expect((await beto.agent.delete(`/api/push/devices/${id}`).expect(200)).body.devices).toEqual([]);
    await api().get('/api/push/devices').expect(401);
  });

  it('los avisos del correo llegan también por push según cada preferencia', async () => {
    const { familyId, users, mail } = await family();
    const [ana, beto] = [users.ana!, users.beto!];
    await device(beto).expect(200);
    const res = await beto.agent.patch('/api/me/settings').send({ newLists: false }).expect(200);
    expect(res.body.user.push).toEqual({
      newLists: true,
      assignments: true,
      reminders: true,
      secretViews: true,
      finance: true,
      scheduled: true,
      quietStart: 0,
      quietEnd: 0,
    });

    const before = mail.sent.length;
    const list = await createList(ana, familyId, { name: 'Súper' });
    await settleBackground();
    // Correo apagado, push encendido: solo push, con el asunto como título y la ruta de la lista
    expect(mail.sent.slice(before)).toEqual([]);
    expect(pushed()).toEqual([
      expect.objectContaining({
        title: 'ana creó la lista «Súper» en Casa',
        tag: `list-${list.id}`,
        data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url: `/listas/${list.id}` } } },
      }),
    ]);

    await beto.agent.patch('/api/me/settings').send({ pushNewLists: false }).expect(200);
    await createList(ana, familyId, { name: 'Otra' });
    await settleBackground();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('horas de silencio: se guarda y sale al terminar; "Recordarme en 1 hora" sirve una vez', async () => {
    const { users } = await family();
    const ana = users.ana!;
    await device(ana).expect(200);
    await ana.agent.patch('/api/me/settings').send({ quietStart: 22, quietEnd: 7 }).expect(200);
    const message = { type: 'reminders' as const, title: 'Recordatorio', body: 'Pagar la luz', url: '/listas/1', snooze: true };

    // Fechas de ayer y hoy: el botón vence 24 horas después de enviarse
    const [yesterday, today] = [addDays(todayIn('UTC'), -1), todayIn('UTC')];
    expect(await pushService.send(ana.user.id, message, new Date(`${yesterday}T23:10:00Z`))).toBe(0);
    expect(await pushService.flush(new Date(`${today}T06:07:00Z`))).toBe(0);
    expect(await pushService.flush(new Date(`${today}T07:07:00Z`))).toBe(1);
    expect(await pushService.flush(new Date(`${today}T08:07:00Z`))).toBe(0);

    const [n] = pushed();
    expect(n.actions).toEqual([{ action: 'snooze', title: 'Recordarme en 1 hora' }]);
    const url: string = n.data.onActionClick.snooze.url;
    expect(url).toMatch(/^\/api\/push\/act\/[0-9a-f-]{36}$/);
    // El botón no necesita sesión (llega desde el service worker) y sirve una sola vez
    await api().get(url).expect(204);
    await api().get(url).expect(404);
    const { rows } = await db().query<{ send_after: Date }>('SELECT send_after FROM push_queue');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.send_after.getTime() - Date.now()).toBeGreaterThan(59 * 60_000);
    await api().get('/api/push/act/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('sin llaves VAPID no hay push', async () => {
    const { users } = await family();
    keys.privateKey = undefined;
    try {
      expect((await users.ana!.agent.get('/api/push/config')).body).toEqual({ enabled: false, publicKey: null });
      expect((await users.ana!.agent.post('/api/push/test').send({})).body).toEqual({ sent: 0 });
    } finally {
      keys.privateKey = 'private';
    }
  });
});
