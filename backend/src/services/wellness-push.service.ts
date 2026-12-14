import { db } from '../config/database.js';
import { weighReminder } from '../lib/fitness.js';
import { DRAWN_EXERCISES } from '../lib/drawn-exercises.js';
import { waterGoal } from '../lib/foods.js';
import { LIBRARY_EXERCISES } from '../lib/library-exercises.js';
import type { PushMessage } from '../lib/push.js';
import { addDays } from '../lib/recurrence.js';
import { exercisesRepository } from '../repositories/exercises.repository.js';
import { fitnessRepository } from '../repositories/fitness.repository.js';
import { nutritionRepository } from '../repositories/nutrition.repository.js';
import { wellnessPushRepository as repo, type WellnessPush, type WellnessTarget } from '../repositories/wellness-push.repository.js';
import { fitnessService } from './fitness.service.js';
import { nutritionService } from './nutrition.service.js';
import { pushEnabled, pushService } from './push.service.js';
import { localParts } from './reminders.service.js';

export type Locale = 'es' | 'en';
const num = (n: number, locale: Locale, digits = 0) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-ES', { maximumFractionDigits: digits }).format(n);
const liters = (ml: number, locale: Locale) => `${num(ml / 1000, locale, 2)} L`;

/** El agua se reparte entre las 9:00 y las 21:00; se avisa en estas horas si va atrasada */
export const WATER_HOURS = [11, 13, 15, 17, 19];
/** Lo que debería llevar a esa hora (a las 15:00, la mitad) */
export const waterExpected = (goal: number, hour: number) => Math.round((goal * Math.min(1, Math.max(0, (hour - 9) / 12))) / 10) * 10;

/** Ventana de dos horas desde la hora pedida: si el cron se salta una pasada, el aviso sale en la siguiente */
const inWindow = (hour: number, from: number) => hour >= from && hour < from + 2;

const T = {
  es: {
    trainingTitle: (r: string) => `Hoy toca: ${r}`,
    trainingBody: (n: number) => `${n} ejercicios. Toca para empezar cuando quieras.`,
    start: 'Empezar rutina',
    weighTitle: 'Hoy toca pesarte',
    weighBody: 'Anota tu peso en Bienestar para seguir tu tendencia.',
    waterTitle: 'Toca tomar agua 💧',
    waterBody: (has: string, goal: string) => `Llevas ${has} de ${goal}.`,
    glass: (ml: number) => `+ Vaso ${ml} ml`,
    mealsTitle: '¿Anotaste tus comidas de hoy?',
    mealsBody: 'Aún no anotas la cena. Anótala o toca "Terminé por hoy".',
    proteinTitle: 'Te falta proteína hoy',
    proteinBody: (has: string, goal: string) => `Llevas ${has} de ${goal} g. Una porción en la cena te acerca a la meta.`,
    proteinBodyPlain: 'Vas por debajo de la mitad. Una porción en la cena te acerca a la meta.',
    shareTitle: (from: string, dish: string) => `${from} anotó ${dish}`,
    shareBody: '¿Cuánto comiste? Toca para anotar tu porción.',
    onePortion: 'Anotar 1 porción',
    weekTitle: 'Tu semana',
    weekTraining: (done: number, planned: number) => (planned ? `${done} de ${planned} entrenamientos` : `${done} entrenamientos`),
    weekKcal: (kcal: string) => `${kcal} kcal de promedio por día`,
    weekDays: (n: number) => `comidas anotadas ${n} días`,
    recordTitle: '🏆 ¡Nuevo récord!',
    recordBody: (exercise: string, value: string) => `${exercise}: ${value}`,
    groupRecordTitle: (who: string) => `🏆 ${who} hizo un récord`,
    groupRecordBody: (exercise: string) => `En ${exercise}. ¡Felicítalo!`,
    goalTitle: '🎯 ¡Llegaste a tu meta de peso!',
    goalBody: 'Mira tu avance en Bienestar y elige tu próximo objetivo.',
    groupGoalTitle: (who: string) => `🎯 ${who} llegó a su meta`,
    groupGoalBody: '¡Felicítalo!',
    reps: (n: number) => `${n} repeticiones`,
    streakTitle: (n: number) => `🔥 ¡${n} semanas seguidas!`,
    streakBody: (n: number) => `Cumpliste tu plan ${n} semanas seguidas. Míralo en Logros.`,
    groupStreakTitle: (who: string, n: number) => `🔥 ${who} lleva ${n} semanas seguidas`,
    firstTitle: '💪 ¡Primer entrenamiento!',
    firstBody: 'Ya empezaste. Mira cómo vas en Progreso.',
    loggingTitle: (n: number) => `📒 ${n} días anotando`,
    loggingBody: (n: number) => `Anotaste tus comidas ${n} días seguidos.`,
    groupLoggingTitle: (who: string, n: number) => `📒 ${who} lleva ${n} días anotando sus comidas`,
    cheer: '¡Felicítalo!',
    halfTitle: (title: string) => `Reto «${title}»: van a la mitad`,
    halfBody: (done: string, target: string) => `Llevan ${done} de ${target}. ¡Sigan así!`,
    doneTitle: (title: string) => `🏅 ¡Cumplieron el reto «${title}»!`,
    doneBody: (target: string) => `Entre todos llegaron a ${target}. Quedó en sus Logros.`,
  },
  en: {
    trainingTitle: (r: string) => `Today: ${r}`,
    trainingBody: (n: number) => `${n} exercises. Tap to start whenever you're ready.`,
    start: 'Start workout',
    weighTitle: 'Time to weigh in',
    weighBody: 'Log your weight in Wellness to keep your trend.',
    waterTitle: 'Time for some water 💧',
    waterBody: (has: string, goal: string) => `You've had ${has} of ${goal}.`,
    glass: (ml: number) => `+ Glass ${ml} ml`,
    mealsTitle: 'Did you log your meals today?',
    mealsBody: 'Dinner isn\'t logged yet. Log it or tap "I\'m done for today".',
    proteinTitle: 'Low on protein today',
    proteinBody: (has: string, goal: string) => `You've had ${has} of ${goal} g. A serving at dinner gets you closer.`,
    proteinBodyPlain: "You're under halfway. A serving at dinner gets you closer.",
    shareTitle: (from: string, dish: string) => `${from} logged ${dish}`,
    shareBody: 'How much did you eat? Tap to log your serving.',
    onePortion: 'Log 1 serving',
    weekTitle: 'Your week',
    weekTraining: (done: number, planned: number) => (planned ? `${done} of ${planned} workouts` : `${done} workouts`),
    weekKcal: (kcal: string) => `${kcal} kcal a day on average`,
    weekDays: (n: number) => `meals logged on ${n} days`,
    recordTitle: '🏆 New record!',
    recordBody: (exercise: string, value: string) => `${exercise}: ${value}`,
    groupRecordTitle: (who: string) => `🏆 ${who} set a record`,
    groupRecordBody: (exercise: string) => `In ${exercise}. Congratulate them!`,
    goalTitle: '🎯 You reached your weight goal!',
    goalBody: 'See your progress in Wellness and choose your next goal.',
    groupGoalTitle: (who: string) => `🎯 ${who} reached their goal`,
    groupGoalBody: 'Congratulate them!',
    reps: (n: number) => `${n} reps`,
    streakTitle: (n: number) => `🔥 ${n} weeks in a row!`,
    streakBody: (n: number) => `You kept your plan ${n} weeks in a row. See it in Achievements.`,
    groupStreakTitle: (who: string, n: number) => `🔥 ${who} is on a ${n}-week streak`,
    firstTitle: '💪 First workout!',
    firstBody: "You've started. See how you're doing in Progress.",
    loggingTitle: (n: number) => `📒 ${n} days logging`,
    loggingBody: (n: number) => `You logged your meals ${n} days in a row.`,
    groupLoggingTitle: (who: string, n: number) => `📒 ${who} has logged meals ${n} days in a row`,
    cheer: 'Congratulate them!',
    halfTitle: (title: string) => `"${title}" challenge: halfway there`,
    halfBody: (done: string, target: string) => `${done} of ${target} so far. Keep going!`,
    doneTitle: (title: string) => `🏅 You completed the "${title}" challenge!`,
    doneBody: (target: string) => `Together you reached ${target}. It's in your Achievements.`,
  },
};

/** Envía una vez por clave */
async function once(userId: string, key: string, message: PushMessage, now: Date): Promise<number> {
  if (!(await repo.once(userId, key))) return 0;
  return pushService.send(userId, message, now);
}

async function training(u: WellnessTarget, date: string, now: Date): Promise<number> {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  const routine = await repo.routineFor(u.id, weekday);
  if (!routine || (await repo.sessions(u.id, date, date))) return 0;
  const t = T[u.locale];
  return once(
    u.id,
    `training:${date}`,
    {
      type: 'training',
      title: t.trainingTitle(routine.name),
      body: t.trainingBody(routine.items),
      url: '/bienestar/entrenamiento',
      tag: 'training',
      snooze: true,
      buttons: [{ action: 'start', title: t.start, kind: 'open', url: '/bienestar/entrenamiento?empezar=1' }],
    },
    now,
  );
}

async function weigh(u: WellnessTarget, date: string, hour: number, now: Date): Promise<number> {
  const profile = await fitnessRepository.findProfile(u.id);
  if (!profile) return 0;
  const rule = { everyDays: profile.weigh_every_days, weekday: profile.weigh_weekday, hour: profile.weigh_hour };
  const { next, due } = weighReminder(rule, await repo.lastWeighIn(u.id), date, hour);
  if (!due) return 0;
  const t = T[u.locale];
  return once(
    u.id,
    `weigh:${next}`,
    { type: 'weigh', title: t.weighTitle, body: t.weighBody, url: '/bienestar', tag: 'weigh', snooze: true },
    now,
  );
}

async function water(u: WellnessTarget, date: string, hour: number, now: Date): Promise<number> {
  const slot = WATER_HOURS.find((h) => inWindow(hour, h));
  if (slot === undefined) return 0;
  const [settings, day, weightKg] = await Promise.all([
    nutritionRepository.settings(u.id),
    nutritionRepository.day(u.id, date),
    fitnessService.currentWeightKg(u.id),
  ]);
  const goal = settings?.water_ml ?? waterGoal(weightKg);
  const glass = settings?.glass_ml ?? 250;
  if (day.water_ml >= waterExpected(goal, slot) - glass) return 0;
  const t = T[u.locale];
  return once(
    u.id,
    `water:${date}:${slot}`,
    {
      type: 'water',
      title: t.waterTitle,
      body: t.waterBody(liters(day.water_ml, u.locale), liters(goal, u.locale)),
      url: '/bienestar/nutricion',
      tag: 'water',
      dropInQuiet: true,
      buttons: [{ action: 'water', title: t.glass(glass), kind: 'request', data: { date, ml: glass } }],
    },
    now,
  );
}

async function mealsAndProtein(u: WellnessTarget, date: string, hour: number, now: Date): Promise<number> {
  const wantsMeals = u.push_meals && inWindow(hour, 21);
  const wantsProtein = u.push_protein && inWindow(hour, 17);
  if (!wantsMeals && !wantsProtein) return 0;
  const day = await nutritionService.day(u.id, date);
  const t = T[u.locale];
  let sent = 0;
  if (wantsMeals && !day.closed) {
    const dinner = day.meals.some((m) => m.id === 'dinner') ? 'dinner' : day.meals.at(-1)!.id;
    if (!day.entries.some((e) => e.meal === dinner))
      sent += await once(
        u.id,
        `meals:${date}`,
        {
          type: 'meals',
          title: t.mealsTitle,
          body: t.mealsBody,
          url: '/bienestar/nutricion',
          tag: 'meals',
          snooze: true,
          dropInQuiet: true,
        },
        now,
      );
  }
  // Sin metas (modo hábitos o sin perfil) no hay aviso de proteína
  if (wantsProtein && day.target && day.totals.protein < day.target.protein / 2)
    sent += await once(
      u.id,
      `protein:${date}`,
      {
        type: 'protein',
        title: t.proteinTitle,
        // Modo sin números: sin cifras en el aviso
        body: u.hide_numbers ? t.proteinBodyPlain : t.proteinBody(num(day.totals.protein, u.locale), num(day.target.protein, u.locale)),
        url: '/bienestar/nutricion',
        tag: 'protein',
        dropInQuiet: true,
      },
      now,
    );
  return sent;
}

/** Domingo 18:00: entrenamientos hechos contra los del plan y el promedio de calorías (o días anotados en modo hábitos) */
async function weekSummary(u: WellnessTarget, date: string, now: Date): Promise<number> {
  const from = addDays(date, -6);
  const [done, planned, days, base] = await Promise.all([
    repo.sessions(u.id, from, date),
    repo.plannedDays(u.id),
    nutritionRepository.totals(u.id, from, date),
    fitnessService.nutritionBase(u.id),
  ]);
  if (!done && !planned && !days.length) return 0;
  const t = T[u.locale];
  const avg = days.length ? days.reduce((s, d) => s + d.kcal, 0) / days.length : 0;
  const parts = [t.weekTraining(done, planned)];
  if (days.length) parts.push(base.habits || u.hide_numbers ? t.weekDays(days.length) : t.weekKcal(num(avg, u.locale)));
  return once(
    u.id,
    `week:${date}`,
    { type: 'weekSummary', title: t.weekTitle, body: parts.join(' · '), url: '/bienestar/entrenamiento', tag: 'week' },
    now,
  );
}

/** Push a quienes quieren ese aviso (de una lista de ids), una vez por clave */
async function toWanting(
  ids: string[],
  kind: WellnessPush,
  key: string,
  build: (u: WellnessTarget) => PushMessage,
  now = new Date(),
): Promise<number> {
  let sent = 0;
  for (const u of await repo.wanting(ids, kind)) sent += await once(u.id, key, build(u), now);
  return sent;
}

// Botones que hacen algo sin abrir la app
pushService.registerAction('water', async (userId, data: { date: string; ml: number }) => {
  const day = await nutritionRepository.day(userId, data.date);
  await nutritionRepository.saveDay(userId, data.date, { waterMl: Math.min(20000, day.water_ml + data.ml) });
});
pushService.registerAction('share', async (userId, data: { shareId: string }) => {
  await nutritionService.answerShare(userId, data.shareId, { amount: 1, unit: 'serving' });
});

export const wellnessPushService = {
  /** Lo llama el cron cada hora: entrenamiento, pesaje, agua, comidas, proteína y el resumen del domingo */
  async run(now = new Date()): Promise<{ wellnessPush: number }> {
    if (!pushEnabled()) return { wellnessPush: 0 };
    let sent = 0;
    for (const u of await repo.targets()) {
      try {
        const { date, hour } = localParts(now, u.timezone);
        if (u.push_training && inWindow(hour, u.training_push_hour)) sent += await training(u, date, now);
        if (u.push_weigh) sent += await weigh(u, date, hour, now);
        if (u.push_water) sent += await water(u, date, hour, now);
        sent += await mealsAndProtein(u, date, hour, now);
        if (u.push_week_summary && new Date(`${date}T12:00:00Z`).getUTCDay() === 0 && inWindow(hour, 18))
          sent += await weekSummary(u, date, now);
      } catch (err) {
        console.error('[push bienestar]', u.id, err);
      }
    }
    return { wellnessPush: sent };
  },

  /** Comida familiar: a cada persona que comió, con "Anotar 1 porción" */
  async familyMeal(fromId: string, shares: { id: string; to_user: string; date: string }[], dish: string): Promise<void> {
    const from = await nickname(fromId);
    for (const s of shares)
      await toWanting([s.to_user], 'familyMeals', `share:${s.id}`, (u) => ({
        type: 'familyMeals',
        title: T[u.locale].shareTitle(from, dish),
        body: T[u.locale].shareBody,
        url: `/bienestar/nutricion?fecha=${s.date}`,
        tag: `share-${s.id}`,
        buttons: [{ action: 'share', title: T[u.locale].onePortion, kind: 'request', data: { shareId: s.id } }],
      }));
  },

  /**
   * Récord al guardar una sesión: a la persona (con la cifra) y, si comparte su progreso, a su grupo (sin cifras).
   * Una vez por sesión: editarla después no lo repite.
   */
  async session(
    userId: string,
    session: {
      id: string;
      exercises: { id: string; source: string; exerciseId: string }[];
      records: { exerciseId: string; kind: 'weight' | 'e1rm' | 'reps' | 'seconds'; value: number }[];
    },
  ): Promise<void> {
    // El de peso primero; si no, el 1RM estimado; si no, repeticiones; si no, tiempo
    const rec = ['weight', 'e1rm', 'reps', 'seconds'].map((k) => session.records.find((r) => r.kind === k)).find(Boolean);
    const ex = rec && session.exercises.find((e) => e.id === rec.exerciseId);
    if (!rec || !ex) return;
    const profile = await fitnessRepository.findProfile(userId);
    await this.record(
      userId,
      session.id,
      await exerciseName(userId, ex.source, ex.exerciseId),
      rec.kind === 'reps' ? { reps: rec.value } : rec.kind === 'seconds' ? { seconds: rec.value } : { kg: rec.value },
      profile?.units ?? 'metric',
    );
  },

  async record(
    userId: string,
    sessionId: string,
    exercise: { es: string; en: string },
    value: { kg?: number; reps?: number; seconds?: number },
    units: 'metric' | 'imperial',
  ) {
    const who = await nickname(userId);
    await toWanting([userId], 'celebrations', `record:${sessionId}`, (u) => {
      const t = T[u.locale];
      const shown =
        value.kg !== undefined
          ? units === 'imperial'
            ? `${num(value.kg / 0.45359237, u.locale, 1)} lb`
            : `${num(value.kg, u.locale, 1)} kg`
          : value.seconds !== undefined
            ? `${value.seconds} s`
            : t.reps(value.reps ?? 0);
      return {
        type: 'celebrations',
        title: t.recordTitle,
        body: t.recordBody(exercise[u.locale], shown),
        url: `/bienestar/entrenamiento/historial/${sessionId}`,
        tag: 'record',
      };
    });
    await toWanting(await repo.progressViewers(userId), 'groupCelebrations', `record:${sessionId}`, (u) => ({
      type: 'groupCelebrations',
      title: T[u.locale].groupRecordTitle(who),
      body: T[u.locale].groupRecordBody(exercise[u.locale]),
      url: '/bienestar',
      tag: `record-${userId}`,
    }));
  },

  /**
   * Logros con aviso: racha de semanas y días anotando (a la persona y, si comparte su progreso, al grupo) y el
   * primer entrenamiento (solo a la persona). Una vez por logro.
   */
  async milestone(userId: string, key: string, kind: 'streak' | 'logging' | 'first_training', n = 0): Promise<void> {
    await toWanting([userId], 'celebrations', `milestone:${key}`, (u) => {
      const t = T[u.locale];
      return {
        type: 'celebrations',
        title: kind === 'streak' ? t.streakTitle(n) : kind === 'logging' ? t.loggingTitle(n) : t.firstTitle,
        body: kind === 'streak' ? t.streakBody(n) : kind === 'logging' ? t.loggingBody(n) : t.firstBody,
        url: kind === 'first_training' ? '/bienestar/progreso' : '/bienestar/progreso/logros',
        tag: 'milestone',
      };
    });
    if (kind === 'first_training') return;
    const who = await nickname(userId);
    await toWanting(await repo.progressViewers(userId), 'groupCelebrations', `milestone:${userId}:${key}`, (u) => ({
      type: 'groupCelebrations',
      title: kind === 'streak' ? T[u.locale].groupStreakTitle(who, n) : T[u.locale].groupLoggingTitle(who, n),
      body: T[u.locale].cheer,
      url: '/bienestar/progreso/logros',
      tag: `milestone-${userId}`,
    }));
  },

  /** Reto de grupo a la mitad o cumplido: a los participantes, una vez cada uno */
  async challenge(
    userIds: string[],
    c: { id: string; title: string; done: number; target: number; unit: (locale: Locale, n: string) => string },
    stage: 'half' | 'done',
  ): Promise<void> {
    await toWanting(userIds, 'groupCelebrations', `challenge:${c.id}:${stage}`, (u) => {
      const t = T[u.locale];
      const target = c.unit(u.locale, num(c.target, u.locale));
      return {
        type: 'groupCelebrations',
        title: stage === 'half' ? t.halfTitle(c.title) : t.doneTitle(c.title),
        body: stage === 'half' ? t.halfBody(num(c.done, u.locale), target) : t.doneBody(target),
        url: '/bienestar/progreso',
        tag: `challenge-${c.id}`,
      };
    });
  },

  /** Meta de peso alcanzada: una vez por objetivo (fecha de inicio y peso meta) */
  async goal(userId: string, key: string): Promise<void> {
    const who = await nickname(userId);
    await toWanting([userId], 'celebrations', `goal:${key}`, (u) => ({
      type: 'celebrations',
      title: T[u.locale].goalTitle,
      body: T[u.locale].goalBody,
      url: '/bienestar',
      tag: 'goal',
    }));
    await toWanting(await repo.progressViewers(userId), 'groupCelebrations', `goal:${userId}:${key}`, (u) => ({
      type: 'groupCelebrations',
      title: T[u.locale].groupGoalTitle(who),
      body: T[u.locale].groupGoalBody,
      url: '/bienestar',
      tag: `goal-${userId}`,
    }));
  },
};

const NAMES = new Map<string, { es: string; en: string }>([
  ...DRAWN_EXERCISES.map((e) => [`drawn:${e.id}`, e.name] as const),
  ...LIBRARY_EXERCISES.map((e) => [`library:${e.id}`, e.name] as const),
]);

export async function exerciseName(userId: string, source: string, id: string): Promise<{ es: string; en: string }> {
  if (source !== 'custom') return NAMES.get(`${source}:${id}`) ?? { es: 'un ejercicio', en: 'an exercise' };
  const name = (await exercisesRepository.visible(userId)).find((e) => e.id === id)?.name ?? '';
  return { es: name || 'un ejercicio', en: name || 'an exercise' };
}

async function nickname(userId: string): Promise<string> {
  const { rows } = await db().query<{ nickname: string }>('SELECT nickname FROM users WHERE id = $1', [userId]);
  return rows[0]?.nickname ?? '';
}
