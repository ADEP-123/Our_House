import webpush from 'web-push';
import { env } from '../config/env.js';
import { notFound } from '../lib/http-error.js';
import { inQuiet, toPayload, topicOf, type PushMessage } from '../lib/push.js';
import { pushRepository } from '../repositories/push.repository.js';
import { localParts } from './reminders.service.js';

const HOUR = 3_600_000;
const SNOOZE = { es: 'Recordarme en 1 hora', en: 'Remind me in 1 hour' };

export const pushEnabled = () => !!(env.vapid.publicKey && env.vapid.privateKey);

let configured = false;
function configure() {
  if (configured) return;
  webpush.setVapidDetails(env.vapid.subject, env.vapid.publicKey!, env.vapid.privateKey!);
  configured = true;
}

/** Próximo momento (hora en punto) en que la hora local es `hour` */
export function nextLocalHour(now: Date, timeZone: string, hour: number): Date {
  const start = Math.ceil(now.getTime() / HOUR) * HOUR;
  for (let k = 0; k < 26; k++) {
    const at = new Date(start + k * HOUR);
    if (localParts(at, timeZone).hour === hour) return at;
  }
  return new Date(start + 24 * HOUR);
}

/** Envía a todos los dispositivos de la persona; los que el navegador ya dio de baja (404/410) se borran */
async function deliver(userId: string, m: PushMessage, locale: 'es' | 'en', now: Date): Promise<number> {
  const subs = await pushRepository.subscriptions(userId);
  if (!subs.length) return 0;
  configure();
  const expires = new Date(now.getTime() + 24 * HOUR);
  const buttons = [];
  for (const b of m.buttons ?? []) {
    buttons.push(
      b.kind === 'open'
        ? { action: b.action, title: b.title, operation: 'navigateLastFocusedOrOpen', url: b.url ?? m.url }
        : {
            action: b.action,
            title: b.title,
            operation: 'sendRequest',
            url: `/api/push/act/${await pushRepository.createAction(userId, b.action, b.data ?? {}, expires)}`,
          },
    );
  }
  if (m.snooze) {
    const id = await pushRepository.createAction(userId, 'snooze', { message: m }, expires);
    buttons.push({ action: 'snooze', title: SNOOZE[locale], operation: 'sendRequest', url: `/api/push/act/${id}` });
  }
  const payload = JSON.stringify(toPayload(m, buttons.slice(0, 2), locale));
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 12 * 3600,
          topic: topicOf(m.tag ?? m.type),
        });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await pushRepository.removeByEndpoint(s.endpoint);
        else console.error('[push]', status, (err as Error).message);
      }
    }),
  );
  return sent;
}

/** Botones de las notificaciones que hacen algo sin abrir la app */
const handlers: Record<string, (userId: string, data: never, now: Date) => Promise<void>> = {
  async snooze(userId, data: { message: PushMessage }, now) {
    await pushRepository.enqueue(userId, data.message, new Date(now.getTime() + HOUR));
  },
};

export const pushService = {
  config: () => ({ enabled: pushEnabled(), publicKey: pushEnabled() ? env.vapid.publicKey! : null }),

  /**
   * Envía ahora o, si es hora de silencio para esa persona, cuando termine. Nunca lanza: un fallo de push no
   * debe tumbar la acción que lo provocó. Devuelve cuántos dispositivos lo recibieron.
   */
  async send(userId: string, message: PushMessage, now = new Date()): Promise<number> {
    if (!pushEnabled()) return 0;
    try {
      const t = await pushRepository.target(userId);
      if (!t) return 0;
      if (message.type !== 'test' && inQuiet(localParts(now, t.timezone).hour, t.quiet_start, t.quiet_end)) {
        if (!message.dropInQuiet) await pushRepository.enqueue(userId, message, nextLocalHour(now, t.timezone, t.quiet_end));
        return 0;
      }
      return await deliver(userId, message, t.locale, now);
    } catch (err) {
      console.error('[push]', err);
      return 0;
    }
  },

  /** Lo llama el cron cada hora: los que esperaban (silencio o "Recordarme en 1 hora") */
  async flush(now = new Date()): Promise<number> {
    if (!pushEnabled()) return 0;
    let sent = 0;
    for (const q of await pushRepository.takeDue(now)) sent += await this.send(q.user_id, q.message, now);
    await pushRepository.cleanActions(now);
    return sent;
  },

  /** Botón de una notificación: sirve una vez y vence a las 24 horas */
  async act(id: string, now = new Date()): Promise<void> {
    const a = await pushRepository.useAction(id, now);
    const handler = a && handlers[a.action];
    if (!a || !handler) throw notFound('PUSH_ACTION_INVALID');
    await handler(a.user_id, a.data as never, now);
  },

  /** Bienestar agrega los suyos ("+ Vaso", "Anotar 1 porción") sin que push dependa de esos servicios */
  registerAction(action: string, handler: (userId: string, data: never, now: Date) => Promise<void>): void {
    handlers[action] = handler;
  },

  devices: (userId: string) => pushRepository.subscriptions(userId),
  subscribe: pushRepository.subscribe,
  removeDevice: pushRepository.removeById,
};
