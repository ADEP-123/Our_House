import type { PlanItem } from './training-calc';

export const KM_PER_MI = 1.60934;

/** Nombres de los días de lunes a domingo (1 de enero de 2024 fue lunes) */
export function weekdayNames(locale: string, style: 'long' | 'short'): string[] {
  const f = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, i) => {
    const name = f.format(new Date(Date.UTC(2024, 0, 1 + i, 12)));
    return name.charAt(0).toUpperCase() + name.slice(1);
  });
}

/** Día de la semana ISO (1 = lunes) de una fecha AAAA-MM-DD */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** "dom, 6 dic" */
export function shortDate(date: string, locale: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Repeticiones ("10" o "8-12") o, por tiempo, los segundos de cada serie ("45 s") */
export function repsText(
  i: Pick<PlanItem, 'repsMin' | 'repsMax'> & { seconds?: number | null },
): string {
  if (i.seconds) return `${i.seconds} s`;
  return i.repsMax ? `${i.repsMin}-${i.repsMax}` : String(i.repsMin ?? '');
}

/** Descanso: "90 s" o "2 min" o "2:30 min" */
export function restText(seconds: number): string {
  if (seconds < 60 || seconds % 30 !== 0) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}:${String(s).padStart(2, '0')} min` : `${m} min`;
}
