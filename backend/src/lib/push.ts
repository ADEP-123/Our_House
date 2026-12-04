import { env } from '../config/env.js';

/** Tipos de aviso; cada uno tiene su preferencia de push (el de prueba siempre sale) */
export type PushType =
  | 'newLists'
  | 'assignments'
  | 'reminders'
  | 'secretViews'
  | 'finance'
  | 'scheduled'
  | 'test'
  // Bienestar (solo push)
  | 'training'
  | 'weigh'
  | 'water'
  | 'meals'
  | 'protein'
  | 'familyMeals'
  | 'weekSummary'
  | 'celebrations'
  | 'groupCelebrations';

/** Botón de la notificación: abre una pantalla o hace algo sin abrir la app (una sola vez) */
export interface PushButton {
  action: string;
  title: string;
  kind: 'open' | 'request';
  url?: string;
  data?: unknown;
}

export interface PushMessage {
  type: PushType;
  title: string;
  body: string;
  /** Ruta de la app que abre la notificación (relativa: /listas/…) */
  url: string;
  /** Un aviso nuevo con la misma etiqueta reemplaza al anterior */
  tag?: string;
  /** Agrega "Recordarme en 1 hora" */
  snooze?: boolean;
  /** En horas de silencio no se guarda para después: ya no sirve (agua, comidas, proteína) */
  dropInQuiet?: boolean;
  buttons?: PushButton[];
}

/** ¿La hora local cae en el silencio? (inicio igual a fin = sin silencio; puede cruzar la medianoche) */
export function inQuiet(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** Ruta relativa a partir de una dirección completa de la app (las de los correos) */
export const appPath = (url: string) => (url.startsWith(env.appUrl) ? url.slice(env.appUrl.length) || '/' : url);

/** Topic del servicio de push (reemplaza un aviso sin entregar con el mismo): ≤ 32 caracteres base64url */
export const topicOf = (tag: string) => tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);

/**
 * Lo que recibe el service worker de Angular: notification con data.onActionClick, que dice qué hace cada botón
 * (navigateLastFocusedOrOpen abre o enfoca la app en esa ruta; sendRequest llama a la URL sin abrirla).
 */
export function toPayload(m: PushMessage, buttons: { action: string; title: string; operation: string; url: string }[], lang: string) {
  const tag = m.tag ?? m.type;
  return {
    notification: {
      title: m.title,
      body: m.body,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-72x72.png',
      lang,
      tag,
      renotify: true,
      actions: buttons.map((b) => ({ action: b.action, title: b.title })),
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: m.url },
          ...Object.fromEntries(buttons.map((b) => [b.action, { operation: b.operation, url: b.url }])),
        },
      },
    },
  };
}
