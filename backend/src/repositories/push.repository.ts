import { db } from '../config/database.js';
import type { PushMessage } from '../lib/push.js';

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string;
  created_at: Date;
  last_seen_at: Date;
}

export interface PushTarget {
  timezone: string;
  locale: 'es' | 'en';
  quiet_start: number;
  quiet_end: number;
}

export const pushRepository = {
  async subscriptions(userId: string): Promise<PushSubscriptionRow[]> {
    const { rows } = await db().query<PushSubscriptionRow>('SELECT * FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at', [
      userId,
    ]);
    return rows;
  },

  /** El endpoint es del navegador: si otra cuenta lo tenía (mismo navegador, otra sesión), pasa a esta */
  async subscribe(userId: string, s: { endpoint: string; p256dh: string; auth: string; label: string }): Promise<void> {
    await db().query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, label) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, p256dh = $3, auth = $4, label = $5, last_seen_at = now()`,
      [userId, s.endpoint, s.p256dh, s.auth, s.label],
    );
  },

  async removeById(userId: string, id: string): Promise<void> {
    await db().query('DELETE FROM push_subscriptions WHERE id = $1 AND user_id = $2', [id, userId]);
  },

  async removeByEndpoint(endpoint: string): Promise<void> {
    await db().query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  },

  async target(userId: string): Promise<PushTarget | null> {
    const { rows } = await db().query<PushTarget>('SELECT timezone, locale, quiet_start, quiet_end FROM users WHERE id = $1', [userId]);
    return rows[0] ?? null;
  },

  async enqueue(userId: string, message: PushMessage, sendAfter: Date): Promise<void> {
    await db().query('INSERT INTO push_queue (user_id, message, send_after) VALUES ($1, $2, $3)', [
      userId,
      JSON.stringify(message),
      sendAfter,
    ]);
  },

  /** Toma (y borra) los avisos que ya pueden salir */
  async takeDue(now: Date): Promise<{ user_id: string; message: PushMessage }[]> {
    const { rows } = await db().query<{ user_id: string; message: PushMessage }>(
      'DELETE FROM push_queue WHERE send_after <= $1 RETURNING user_id, message',
      [now],
    );
    return rows;
  },

  async createAction(userId: string, action: string, data: unknown, expiresAt: Date): Promise<string> {
    const { rows } = await db().query<{ id: string }>(
      'INSERT INTO push_actions (user_id, action, data, expires_at) VALUES ($1, $2, $3, $4) RETURNING id',
      [userId, action, JSON.stringify(data), expiresAt],
    );
    return rows[0]!.id;
  },

  /** Marca el botón como usado; null si no existe, ya se usó o venció */
  async useAction(id: string, now: Date): Promise<{ user_id: string; action: string; data: unknown } | null> {
    const { rows } = await db().query<{ user_id: string; action: string; data: unknown }>(
      `UPDATE push_actions SET used_at = $2 WHERE id = $1 AND used_at IS NULL AND expires_at > $2
       RETURNING user_id, action, data`,
      [id, now],
    );
    return rows[0] ?? null;
  },

  async cleanActions(now: Date): Promise<void> {
    await db().query('DELETE FROM push_actions WHERE expires_at < $1', [now]);
  },
};
