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
import { achievementsRepository } from '../repositories/achievements.repository.js';
import { fitnessRepository } from '../repositories/fitness.repository.js';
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
    const [me, goals, first, trained, logged, planDays, achievements] = await Promise.all([
      fitnessService.me(userId),
      nutritionService.goals(userId),
      repo.firstDate(userId),
      repo.trainedDates(userId),
      repo.loggedDates(userId),
      repo.planDays(userId),
      achievementsRepository.mine(userId),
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
      // La tarjeta de celebración: el logro más reciente sin ver y cuántos más hay
      celebrate: (() => {
        const unseen = achievements.filter((a) => !a.seen);
        const a = unseen[0];
        return a ? { latest: { key: a.key, kind: a.kind, date: a.achieved_on, data: a.data }, more: unseen.length - 1 } : null;
      })(),
      // Días entrenados (con la primera sesión del día) y días anotados de las últimas 53 semanas
      calendar: { from: calendarFrom, trained: calendarSessions, logged: logged.filter((d) => d >= calendarFrom) },
    };
  },

  /**
   * Mi grupo: de cada persona que me comparte su progreso (y los supervisados si soy líder), racha, cumplimiento del
   * período, días entrenados y anotados y hacia dónde va el peso. El cambio de peso solo si comparte sus cifras.
   */
  async group(viewerId: string, range: ProgressRange) {
    const [people, visible] = await Promise.all([fitnessService.people(viewerId), fitnessRepository.visibleTo(viewerId)]);
    const tz = new Map(visible.map((p) => [p.id, p.timezone]));
    return {
      people: await Promise.all(
        people.map(async (p) => {
          const today = todayIn(tz.get(p.id) ?? 'UTC');
          const [first, trained, logged, planDays] = await Promise.all([
            repo.firstDate(p.id),
            repo.trainedDates(p.id),
            repo.loggedDates(p.id),
            repo.planDays(p.id),
          ]);
          const per = period(range, today, first);
          let weightChange: number | null = null;
          if (p.level === 'numbers') {
            const shared = await fitnessService.person(viewerId, p.id);
            const points = ('measurements' in shared ? shared.measurements : []).filter((m) => m.trendKg !== null);
            weightChange = change(points, (m) => m.trendKg, per.from, today);
          }
          return {
            person: { id: p.id, nickname: p.nickname, avatarUrl: p.avatarUrl, avatarPreset: p.avatarPreset },
            level: p.level,
            streak: weekStreak(trained, planDays.length, today).current,
            compliance: compliance(trained, planDays, per.from, today).pct,
            trainedDays: trained.filter((d) => between(d, per.from, today)).length,
            loggedDays: logged.filter((d) => between(d, per.from, today)).length,
            direction: p.direction,
            weightChange,
          };
        }),
      ),
    };
  },

  /** Todo lo del período para el Excel o el CSV: medidas, sesiones, series, comidas y días */
  async export(userId: string, range: ProgressRange) {
    const [me, first, settings] = await Promise.all([fitnessService.me(userId), repo.firstDate(userId), nutritionService.settings(userId)]);
    const p = period(range, me.today, first);
    const [sessions, sets, meals, days, totals] = await Promise.all([
      repo.exportSessions(userId, p.from, me.today),
      repo.exportSets(userId, p.from, me.today),
      repo.exportMeals(userId, p.from, me.today),
      repo.exportDays(userId, p.from, me.today),
      nutritionRepository.totals(userId, p.from, me.today),
    ]);
    const names = new Map(sessions.map((x) => [x.id, x.routine_name]));
    return {
      from: p.from,
      to: me.today,
      units: me.profile?.units ?? null,
      measurements: me.measurements.filter((m) => between(m.date, p.from, me.today)),
      sessions: sessions.map((x) => ({
        date: x.date,
        routine: x.routine_name,
        status: x.status,
        minutes: x.minutes,
        kcal: x.kcal,
        loggedLater: x.logged_later,
      })),
      sets: sets.map((x) => ({
        date: x.date,
        routine: names.get(x.session_id) ?? null,
        source: x.source,
        exerciseId: x.exercise_id,
        kind: x.kind,
        n: x.n,
        done: x.done,
        weightKg: x.weight_kg,
        reps: x.reps,
        seconds: x.seconds,
        effort: x.effort,
        minutes: x.minutes,
        distanceKm: x.distance_km,
      })),
      meals: meals.map((x) => ({ ...x, meal: settings.meals.find((m) => m.id === x.meal)?.name ?? x.meal })),
      // Un día por fecha con algo anotado o con agua
      days: [...new Set([...days.map((d) => d.date), ...totals.map((t) => t.date)])].sort().map((date) => {
        const d = days.find((x) => x.date === date);
        const t = totals.find((x) => x.date === date);
        return {
          date,
          waterMl: d?.water_ml ?? 0,
          closed: d?.closed ?? false,
          kcal: t?.kcal ?? null,
          protein: t?.protein ?? null,
          carbs: t?.carbs ?? null,
          fat: t?.fat ?? null,
        };
      }),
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
