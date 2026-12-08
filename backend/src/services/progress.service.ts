import { badRequest } from '../lib/http-error.js';
import { weekStart } from '../lib/foods.js';
import {
  bodyWeightOn,
  compliance,
  curve,
  dayStreak,
  liftedKg,
  mondays,
  period,
  records,
  weekStreak,
  type DoneSet,
  type ProgressRange,
} from '../lib/progress.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import { usersRepository } from '../repositories/users.repository.js';
import { nutritionRepository } from '../repositories/nutrition.repository.js';
import { progressRepository as repo } from '../repositories/progress.repository.js';
import { fitnessService } from './fitness.service.js';
import { averageOf, nutritionService } from './nutrition.service.js';

/** Últimos récords que se listan */
const LATEST_RECORDS = 8;
/** El calendario muestra las últimas 53 semanas */
const CALENDAR_WEEKS = 53;

const r1 = (n: number) => Math.round(n * 10) / 10;
const between = (d: string, from: string, to: string) => d >= from && d <= to;

type Points = { date: string; weightKg: number; trendKg: number }[];

/** Cambio de la tendencia en el período: del último valor antes de empezar (o el primero) al último */
function change<T extends { date: string }>(rows: readonly T[], value: (r: T) => number | null, from: string, to: string): number | null {
  const known = rows.filter((r) => value(r) !== null && r.date <= to);
  const before = known.filter((r) => r.date < from).at(-1);
  const inside = known.filter((r) => r.date >= from);
  const start = before ?? inside[0];
  const end = inside.at(-1);
  return start && end && start !== end ? r1(value(end)! - value(start)!) : null;
}

/** Volumen, series y sesiones de un rango */
function training(sets: readonly DoneSet[], trained: readonly string[], weights: Points, from: string, to: string) {
  const inRange = sets.filter((s) => between(s.date, from, to));
  return {
    days: trained.filter((d) => between(d, from, to)).length,
    sets: inRange.length,
    volumeKg: Math.round(inRange.reduce((n, s) => n + liftedKg(s, bodyWeightOn(weights, s.date)), 0)),
    inRange,
  };
}

export const progressService = {
  /** El dashboard de la persona para un período, comparado con el anterior del mismo largo */
  async overview(userId: string, range: ProgressRange) {
    const [me, goals, first, trained, logged, planDays] = await Promise.all([
      fitnessService.me(userId),
      nutritionService.goals(userId),
      repo.firstDate(userId),
      repo.trainedDates(userId),
      repo.loggedDates(userId),
      repo.planDays(userId),
    ]);
    const today = me.today;
    const p = period(range, today, first);
    const calendarFrom = addDays(weekStart(today), -7 * (CALENDAR_WEEKS - 1));
    const prev = p.prev;
    const span = { from: prev?.from ?? p.from, to: today };
    const [sets, totals, water, cardio, prevCardio, calendarSessions] = await Promise.all([
      repo.doneSets(userId, today),
      nutritionRepository.totals(userId, span.from, today),
      repo.water(userId, span.from, today),
      repo.cardioMinutes(userId, p.from, today),
      prev ? repo.cardioMinutes(userId, prev.from, prev.to) : Promise.resolve(null),
      repo.firstSessions(userId, calendarFrom),
    ]);

    // ---------- Cuerpo ----------
    const ms = me.measurements;
    const weights: Points = ms
      .filter((m) => m.weightKg !== null)
      .map((m) => ({ date: m.date, weightKg: m.weightKg!, trendKg: m.trendKg! }));
    const body = {
      points: weights.filter((w) => between(w.date, p.from, today)),
      targetKg: me.plan?.progress?.targetKg ?? null,
      weightChange: change(weights, (w) => w.trendKg, p.from, today),
      prevWeightChange: prev ? change(weights, (w) => w.trendKg, prev.from, prev.to) : null,
      waistChange: change(ms, (m) => m.waistCm, p.from, today),
      prevWaistChange: prev ? change(ms, (m) => m.waistCm, prev.from, prev.to) : null,
      fatChange: change(ms, (m) => m.bodyFatPct ?? m.estimatedFatPct, p.from, today),
    };

    // ---------- Entrenamiento ----------
    const now = training(sets, trained, weights, p.from, today);
    const before = prev ? training(sets, trained, weights, prev.from, prev.to) : null;
    const hits = records(sets);
    const periodHits = hits.filter((h) => between(h.date, p.from, today));
    const byKey = new Map<string, { sets: number; sessions: Set<string> }>();
    for (const s of now.inRange) {
      const k = byKey.get(s.key) ?? { sets: 0, sessions: new Set<string>() };
      k.sets++;
      k.sessions.add(s.sessionId);
      byKey.set(s.key, k);
    }
    const weeks = mondays(p.from, today).map((w) => {
      const t = training(sets, trained, weights, w, addDays(w, 6));
      return { week: w, days: t.days, sets: t.sets, volumeKg: t.volumeKg };
    });

    // ---------- Nutrición ----------
    const days = (from: string, to: string) => totals.filter((d) => between(d.date, from, to));
    const waterIn = (from: string, to: string) => water.filter((w) => between(w.date, from, to));
    const waterNow = waterIn(p.from, today);
    const monday = weekStart(today);

    return {
      today,
      range,
      from: p.from,
      to: today,
      weeks: p.weeks,
      prev,
      habits: goals.habits,
      units: me.profile?.units ?? null,
      body,
      training: {
        plannedDays: planDays.length,
        compliance: compliance(trained, planDays, p.from, today),
        prevCompliance: prev ? compliance(trained, planDays, prev.from, prev.to).pct : null,
        streak: weekStreak(trained, planDays.length, today),
        trainedDays: now.days,
        prevTrainedDays: before?.days ?? null,
        sets: now.sets,
        prevSets: before?.sets ?? null,
        volumeKg: now.volumeKg,
        prevVolumeKg: before?.volumeKg ?? null,
        cardioMinutes: cardio,
        prevCardioMinutes: prevCardio,
        weeks,
        records: {
          count: periodHits.length,
          prevCount: prev ? hits.filter((h) => between(h.date, prev.from, prev.to)).length : null,
          latest: periodHits.slice(-LATEST_RECORDS).reverse(),
        },
        // Series por ejercicio (para el mapa muscular) y lo que se puede ver en la curva
        doneSets: [...byKey].map(([key, v]) => {
          const [source, ...id] = key.split(':');
          return { source, exerciseId: id.join(':'), sets: v.sets };
        }),
        exercises: [...byKey]
          .map(([key, v]) => ({ key, sessions: v.sessions.size }))
          .sort((a, b) => b.sessions - a.sessions || a.key.localeCompare(b.key)),
      },
      nutrition: {
        target: goals.target,
        daysLogged: days(p.from, today).length,
        prevDaysLogged: prev ? days(prev.from, prev.to).length : null,
        average: averageOf(days(p.from, today)),
        prevAverage: prev ? averageOf(days(prev.from, prev.to)) : null,
        water: {
          goal: goals.waterGoal,
          avgMl: waterNow.length ? Math.round(waterNow.reduce((n, w) => n + w.ml, 0) / waterNow.length) : null,
          daysMet: waterNow.filter((w) => w.ml >= goals.waterGoal).length,
        },
        streak: dayStreak(logged, today),
      },
      // Lo mismo que el resumen del domingo, de lunes a hoy
      thisWeek: {
        from: monday,
        trainedDays: trained.filter((d) => between(d, monday, today)).length,
        plannedDays: planDays.length,
        records: hits.filter((h) => between(h.date, monday, today)).length,
        daysLogged: days(monday, today).length,
        avgKcal: averageOf(days(monday, today))?.kcal ?? null,
        waterDaysMet: waterIn(monday, today).filter((w) => w.ml >= goals.waterGoal).length,
      },
      // Días entrenados (con la primera sesión del día) y días anotados de las últimas 53 semanas
      calendar: { from: calendarFrom, trained: calendarSessions, logged: logged.filter((d) => d >= calendarFrom) },
    };
  },

  /** La curva de un ejercicio en el período: peso máximo, 1RM estimado y repeticiones sin peso por sesión */
  async exercise(userId: string, key: string, range: ProgressRange) {
    if (!/^(drawn|custom|library):.{1,80}$/.test(key)) throw badRequest('VALIDATION', { fields: { key: 'PROGRESS_KEY_INVALID' } });
    const [user, first] = await Promise.all([usersRepository.findById(userId), repo.firstDate(userId)]);
    const today = todayIn(user?.timezone ?? 'UTC');
    const p = period(range, today, first);
    const points = curve(await repo.doneSets(userId, today, key));
    return { key, from: p.from, to: today, points: points.filter((x) => x.date >= p.from) };
  },
};
