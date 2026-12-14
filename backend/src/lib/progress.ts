import { daysBetween } from './fitness.js';
import { weekStart } from './foods.js';
import { addDays } from './recurrence.js';
import { bestOf, recordValue, setRecord, type Best, type RecordKind } from './training.js';

/** Períodos del dashboard en semanas completas (lunes a domingo); "all" va desde el primer dato */
export const RANGES = { '4w': 4, '3m': 13, '6m': 26, '1y': 52, all: null } as const;
export type ProgressRange = keyof typeof RANGES;

export interface Period {
  from: string;
  to: string;
  weeks: number;
  /** El período anterior del mismo largo (null en "all") */
  prev: { from: string; to: string } | null;
}

/** Del lunes de hace N-1 semanas a hoy; el anterior son las N semanas justo antes */
export function period(range: ProgressRange, today: string, first: string | null): Period {
  const monday = weekStart(today);
  const n = RANGES[range];
  if (n === null) {
    const from = weekStart(first && first < today ? first : today);
    return { from, to: today, weeks: daysBetween(from, monday) / 7 + 1, prev: null };
  }
  const from = addDays(monday, -7 * (n - 1));
  return { from, to: today, weeks: n, prev: { from: addDays(from, -7 * n), to: addDays(from, -1) } };
}

/** Lunes de cada semana entre dos fechas */
export function mondays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) out.push(w);
  return out;
}

const inside = (d: string, from: string, to: string) => d >= from && d <= to;

/** Días distintos con entrenamiento en cada semana (por su lunes) */
function daysPerWeek(dates: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of new Set(dates)) out.set(weekStart(d), (out.get(weekStart(d)) ?? 0) + 1);
  return out;
}

export interface Streak {
  current: number;
  best: number;
  /** Primer día (o lunes) de la racha actual; null sin racha */
  since: string | null;
}

/**
 * Racha de semanas cumplidas: al menos los días del plan (1 sin plan). La semana en curso suma si ya se cumplió
 * y no rompe la racha mientras no termina.
 */
export function weekStreak(trained: readonly string[], plannedDays: number, today: string): Streak {
  if (!trained.length) return { current: 0, best: 0, since: null };
  const goal = Math.max(1, plannedDays);
  const byWeek = daysPerWeek(trained);
  const thisWeek = weekStart(today);
  let run = 0;
  let best = 0;
  let since: string | null = null;
  for (const w of mondays([...trained].sort()[0]!, today)) {
    const met = (byWeek.get(w) ?? 0) >= goal;
    if (met && run === 0) since = w;
    if (w === thisWeek) {
      if (met) run++;
    } else run = met ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best, since: run ? since : null };
}

/** Racha de días con algo anotado; hoy sin anotar todavía no la rompe */
export function dayStreak(dates: readonly string[], today: string): Streak {
  const set = new Set(dates);
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of [...set].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let current = 0;
  let since: string | null = null;
  for (let d = set.has(today) ? today : addDays(today, -1); set.has(d); d = addDays(d, -1)) {
    current++;
    since = d;
  }
  return { current, best, since };
}

/**
 * Cumplimiento: días entrenados contra los días del plan (1 = lunes … 7 = domingo) en cada semana del período,
 * sin contar más de lo planeado por semana. En la semana en curso solo cuentan los días del plan que ya pasaron.
 */
export function compliance(
  trained: readonly string[],
  planDays: readonly number[],
  from: string,
  to: string,
): { pct: number | null; done: number; planned: number } {
  const byWeek = daysPerWeek(trained.filter((d) => inside(d, from, to)));
  let done = 0;
  let planned = 0;
  for (const w of mondays(from, to)) {
    const p = planDays.filter((d) => inside(addDays(w, d - 1), from, to)).length;
    done += Math.min(byWeek.get(w) ?? 0, p);
    planned += p;
  }
  return { pct: planned ? Math.round((done / planned) * 100) : null, done, planned };
}

/** Una serie hecha de fuerza (con repeticiones), en el orden en que se hizo */
export interface DoneSet {
  sessionId: string;
  date: string;
  key: string;
  weightKg: number | null;
  /** 0 en las series por tiempo */
  reps: number;
  seconds?: number | null;
}

/** Peso corporal de un día: la tendencia del último pesaje hasta ese día (o el primero, si es antes) */
export function bodyWeightOn(points: readonly { date: string; trendKg: number }[], date: string): number | null {
  let out: number | null = points[0]?.trendKg ?? null;
  for (const p of points) if (p.date <= date) out = p.trendKg;
  return out;
}

/** Kilos levantados de una serie: sin peso (o 0) cuenta el peso corporal */
export const liftedKg = (s: Pick<DoneSet, 'weightKg' | 'reps'>, bodyKg: number | null) => (s.weightKg || bodyKg || 0) * s.reps;

export interface RecordHit {
  date: string;
  sessionId: string;
  key: string;
  kind: RecordKind;
  value: number;
}

/**
 * Récords de todo el historial con la misma regla del detalle de la sesión: cada serie contra lo mejor de las
 * sesiones anteriores (la primera vez de un ejercicio no hay récord).
 */
export function records(sets: readonly DoneSet[]): RecordHit[] {
  const prior = new Map<string, Best>();
  const out: RecordHit[] = [];
  let i = 0;
  while (i < sets.length) {
    const sessionId = sets[i]!.sessionId;
    const running = new Map<string, Best | null>();
    const seen = new Map<string, DoneSet[]>();
    for (; i < sets.length && sets[i]!.sessionId === sessionId; i++) {
      const s = sets[i]!;
      const set = { done: true, weightKg: s.weightKg || null, reps: s.reps, seconds: s.seconds ?? null };
      let best = running.has(s.key) ? running.get(s.key)! : (prior.get(s.key) ?? null);
      const kind = setRecord(set, best);
      if (kind)
        out.push({
          date: s.date,
          sessionId,
          key: s.key,
          kind,
          value: recordValue(kind, set),
        });
      if (best) best = bestOf([set], best);
      running.set(s.key, best);
      if (seen.has(s.key)) seen.get(s.key)!.push(s);
      else seen.set(s.key, [s]);
    }
    for (const [key, list] of seen)
      prior.set(
        key,
        bestOf(
          list.map((s) => ({ done: true, weightKg: s.weightKg || null, reps: s.reps, seconds: s.seconds ?? null })),
          prior.get(key),
        ),
      );
  }
  return out;
}

export interface CurvePoint {
  date: string;
  sessionId: string;
  /** Peso máximo, 1RM estimado, repeticiones máximas sin peso y más tiempo aguantado de esa sesión */
  weightKg: number | null;
  e1rm: number | null;
  reps: number | null;
  seconds: number | null;
}

/** La curva de un ejercicio: un punto por sesión (las series ya vienen filtradas por ese ejercicio y en orden) */
export function curve(sets: readonly DoneSet[]): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (const s of sets) {
    let p = out.at(-1);
    if (p?.sessionId !== s.sessionId)
      out.push((p = { date: s.date, sessionId: s.sessionId, weightKg: null, e1rm: null, reps: null, seconds: null }));
    const b = bestOf([{ done: true, weightKg: s.weightKg || null, reps: s.reps, seconds: s.seconds ?? null }], p);
    p.weightKg = b.weightKg;
    p.e1rm = b.e1rm;
    p.reps = b.reps;
    p.seconds = b.seconds ?? null;
  }
  return out;
}
