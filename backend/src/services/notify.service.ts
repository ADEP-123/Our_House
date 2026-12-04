import type { EmailContent } from '../lib/email-templates.js';
import { mailer } from '../lib/mailer.js';
import { appPath, type PushType } from '../lib/push.js';
import { pushService } from './push.service.js';

/** Quien recibe un aviso y por qué canales lo quiere (según sus preferencias) */
export interface Channels {
  id: string;
  email: string;
  by_email: boolean;
  by_push: boolean;
}

/**
 * Columnas y condición SQL para elegir a quien recibe un aviso por correo (confirmado y activado) o por push
 * (activado y con algún dispositivo). `a` es el alias de users con punto (p. ej. 'u.').
 */
export function channels(emailCol: string, pushCol: string, a = '') {
  const byEmail = `(${a}${emailCol} AND ${a}email_verified_at IS NOT NULL)`;
  const byPush = `(${a}${pushCol} AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = ${a}id))`;
  return {
    select: `${byEmail} AS by_email, ${byPush} AS by_push`,
    where: `(${byEmail} OR ${byPush})`,
  };
}

/** El mismo aviso por correo y por push: el asunto es el título y el primer párrafo, el texto */
export async function deliver(
  r: Channels,
  type: PushType,
  content: EmailContent,
  url: string,
  opts: { tag?: string; snooze?: boolean } = {},
): Promise<void> {
  await Promise.all([
    r.by_email ? mailer.send(r.email, content) : undefined,
    r.by_push ? pushService.send(r.id, { type, title: content.subject, body: content.summary, url: appPath(url), ...opts }) : undefined,
  ]);
}
