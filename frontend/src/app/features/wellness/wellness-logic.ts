import type { Measurement } from './wellness.models';

/** Rangos de la gráfica de peso (en días; null = todo) */
export const CHART_RANGES = [
  { id: 'm1', days: 31 },
  { id: 'm3', days: 92 },
  { id: 'm6', days: 183 },
  { id: 'y1', days: 366 },
  { id: 'all', days: null },
] as const;
export type ChartRange = (typeof CHART_RANGES)[number]['id'];

const DAY = 86_400_000;
export const isoTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const shiftIso = (iso: string, days: number) =>
  new Date(isoTime(iso) + days * DAY).toISOString().slice(0, 10);

/** Pesajes dentro del rango, contando hacia atrás desde hoy */
export function weighInsIn(list: Measurement[], range: ChartRange, today: string) {
  const days = CHART_RANGES.find((r) => r.id === range)!.days;
  const from = days === null ? '' : shiftIso(today, -days);
  return list
    .filter(
      (m): m is Measurement & { weightKg: number; trendKg: number } =>
        m.weightKg != null && m.trendKg != null,
    )
    .filter((m) => m.date >= from);
}

/** El rango más corto que muestra al menos dos pesajes (si no, todo) */
export function defaultRange(list: Measurement[], today: string): ChartRange {
  for (const r of CHART_RANGES) if (weighInsIn(list, r.id, today).length >= 2) return r.id;
  return 'all';
}

/** Eje con 3 a 5 marcas redondas que incluye [lo, hi] */
export function niceAxis(lo: number, hi: number): { min: number; max: number; ticks: number[] } {
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2;
    lo = mid - 1;
    hi = mid + 1;
  }
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
  return { min, max, ticks };
}

/** Cambio de la tendencia en las últimas 4 semanas (null si no hay pesajes suficientes) */
export function change4w(list: Measurement[], today: string): number | null {
  const weights = list.filter((m) => m.trendKg != null);
  if (weights.length < 2) return null;
  const from = shiftIso(today, -28);
  const startIdx = weights.findIndex((m) => m.date >= from);
  if (startIdx < 0) return null;
  const before = weights[Math.max(0, startIdx - 1)]!;
  return Math.round((weights.at(-1)!.trendKg! - before.trendKg!) * 10) / 10;
}

/** Lo último medido de cada medida (cada una por separado) */
export function latestMeasures(list: Measurement[]) {
  const last = <K extends keyof Measurement>(key: K) =>
    [...list].reverse().find((m) => m[key] != null)?.[key] ?? null;
  return {
    neckCm: last('neckCm') as number | null,
    armCm: last('armCm') as number | null,
    waistCm: last('waistCm') as number | null,
    hipCm: last('hipCm') as number | null,
    thighCm: last('thighCm') as number | null,
  };
}
