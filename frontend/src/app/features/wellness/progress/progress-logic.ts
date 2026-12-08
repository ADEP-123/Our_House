import { isoTime, shiftIso } from '../wellness-logic';

export type Direction = 'down' | 'up' | 'steady';

/** Hacia dónde va un cambio (por debajo del umbral, estable) */
export const direction = (change: number, steady: number): Direction =>
  Math.abs(change) < steady ? 'steady' : change < 0 ? 'down' : 'up';

/** Cambio contra el período anterior en %; null sin anterior o si antes era 0 */
export function pctChange(now: number, prev: number | null): number | null {
  if (prev === null || prev === 0) return null;
  return Math.round(((now - prev) / prev) * 100);
}

/** Promedio de calorías contra la meta: por debajo (< 90 %), en la meta o por encima (> 110 %) */
export function kcalStatus(avg: number, goal: number): 'under' | 'on' | 'over' {
  return avg < goal * 0.9 ? 'under' : avg > goal * 1.1 ? 'over' : 'on';
}

/** Semanas transcurridas del período (la semana en curso cuenta por los días que van) */
export const weeksElapsed = (from: string, today: string) =>
  (Math.round((isoTime(today) - isoTime(from)) / 86_400_000) + 1) / 7;

/** Series por semana de cada músculo en el período */
export function weeklySets(total: Record<string, number>, weeks: number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(total).map(([m, n]) => [m, Math.round((n / weeks) * 10) / 10]),
  );
}

export interface CalendarDay {
  date: string;
  /** Primera sesión de ese día (null si no entrenó) */
  sessionId: string | null;
  logged: boolean;
  future: boolean;
}

/** Calendario: una columna por semana (lunes a domingo) desde el lunes `from` hasta la semana de hoy */
export function calendarWeeks(
  from: string,
  today: string,
  trained: readonly { date: string; sessionId: string }[],
  logged: readonly string[],
): CalendarDay[][] {
  const sessions = new Map(trained.map((t) => [t.date, t.sessionId]));
  const notes = new Set(logged);
  const weeks: CalendarDay[][] = [];
  for (let monday = from; monday <= today; monday = shiftIso(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const date = shiftIso(monday, i);
        return {
          date,
          sessionId: sessions.get(date) ?? null,
          logged: notes.has(date),
          future: date > today,
        };
      }),
    );
  }
  return weeks;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

const ICONS: Record<string, string> = {
  record: '🏆',
  streak: '🔥',
  goal: '🎯',
  first_training: '💪',
  logging: '📒',
  challenge: '🏅',
};

/** Ícono y texto de un logro (con apodo si es de otra persona) */
export function achievementText(
  a: {
    kind: string;
    data: { weeks?: number; days?: number; exercise?: { es: string; en: string }; title?: string };
    person?: { nickname: string };
  },
  t: Translate,
  locale: string,
): { icon: string; text: string } {
  const exercise = a.data.exercise?.[locale === 'en' ? 'en' : 'es'] ?? '';
  const text = t(`wellness.achievements.kinds.${a.kind}`, {
    n: a.data.weeks ?? a.data.days ?? 0,
    exercise,
    title: a.data.title ?? '',
  });
  return {
    icon: ICONS[a.kind] ?? '⭐',
    text: a.person ? t('wellness.achievements.of', { who: a.person.nickname, text }) : text,
  };
}
