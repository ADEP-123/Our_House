import { dayStreak, weekStreak } from '../lib/progress.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import { achievementsRepository as repo, type AchievementRow } from '../repositories/achievements.repository.js';
import { fitnessRepository } from '../repositories/fitness.repository.js';
import { progressRepository } from '../repositories/progress.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { exerciseName, wellnessPushService } from './wellness-push.service.js';

/** Rachas de semanas que son logro */
export const STREAK_WEEKS = [4, 8, 12];
/** Días seguidos anotando comidas que son logro */
export const LOGGING_DAYS = 30;
/** Los logros del grupo que se muestran (días hacia atrás) */
const GROUP_DAYS = 90;

const today = async (userId: string) => todayIn((await usersRepository.findById(userId))?.timezone ?? 'UTC');

const view = (r: AchievementRow) => ({
  key: r.key,
  kind: r.kind,
  date: r.achieved_on,
  data: r.data,
  seen: r.seen,
});

/**
 * Logros de Bienestar: récord, rachas de 4, 8 y 12 semanas, meta de peso, primer entrenamiento, 30 días anotando
 * y retos cumplidos. Se ganan al pasar (desde esta versión, sin calcular el historial) y cada uno una sola vez.
 */
export const achievementsService = {
  /** Al guardar una sesión: primer entrenamiento, el récord de la sesión y las rachas */
  async fromSession(
    userId: string,
    session: {
      id: string;
      date: string;
      exercises: { id: string; source: string; exerciseId: string }[];
      records: { exerciseId: string; kind: 'weight' | 'e1rm' | 'reps' | 'seconds' }[];
    },
  ): Promise<void> {
    const [trained, planDays, now] = await Promise.all([
      progressRepository.trainedDates(userId),
      progressRepository.planDays(userId),
      today(userId),
    ]);
    if (trained.length === 1 && (await repo.grant(userId, 'first_training', 'first_training', {}, session.date)))
      await wellnessPushService.milestone(userId, 'first_training', 'first_training');

    // El de peso primero; si no, el 1RM estimado; si no, repeticiones; si no, tiempo (como el aviso)
    const rec = ['weight', 'e1rm', 'reps', 'seconds'].map((k) => session.records.find((r) => r.kind === k)).find(Boolean);
    const ex = rec && session.exercises.find((e) => e.id === rec.exerciseId);
    if (rec && ex)
      await repo.grant(
        userId,
        `record:${session.id}`,
        'record',
        { sessionId: session.id, exercise: await exerciseName(userId, ex.source, ex.exerciseId), recordKind: rec.kind },
        session.date,
      );

    // Cada marco (4, 8, 12) una vez por racha: la clave lleva el lunes en que empezó
    const { current, since } = weekStreak(trained, planDays.length, now);
    for (const weeks of STREAK_WEEKS.filter((n) => n <= current)) {
      const key = `streak${weeks}:${since}`;
      if (await repo.grant(userId, key, 'streak', { weeks }, now)) await wellnessPushService.milestone(userId, key, 'streak', weeks);
    }
  },

  /** Meta de peso alcanzada (la clave es el inicio del objetivo y el peso meta) */
  async fromGoal(userId: string, goalKey: string): Promise<void> {
    await repo.grant(userId, `goal:${goalKey}`, 'goal', {}, await today(userId));
  },

  /** Al anotar comidas: 30 días seguidos */
  async fromLog(userId: string): Promise<void> {
    const now = await today(userId);
    // Una vez por racha (aunque el día 30 llegue por otra vía, se da con la siguiente comida)
    const { current, since } = dayStreak(await progressRepository.loggedDates(userId), now);
    if (current < LOGGING_DAYS) return;
    const key = `logging${LOGGING_DAYS}:${since}`;
    if (await repo.grant(userId, key, 'logging', { days: LOGGING_DAYS }, now))
      await wellnessPushService.milestone(userId, key, 'logging', LOGGING_DAYS);
  },

  /** Reto cumplido: un logro para cada participante */
  async fromChallenge(userIds: readonly string[], challenge: { id: string; title: string }, date: string): Promise<void> {
    for (const id of userIds) await repo.grant(id, `challenge:${challenge.id}`, 'challenge', { title: challenge.title }, date);
  },

  /** Mis logros y los recientes de quienes me comparten su progreso (sin cifras) */
  async list(userId: string) {
    const people = await fitnessRepository.visibleTo(userId);
    const [mine, group] = await Promise.all([
      repo.mine(userId),
      repo.of(
        people.map((p) => p.id),
        addDays(await today(userId), -GROUP_DAYS),
      ),
    ]);
    return {
      mine: mine.map(view),
      group: group.map((r) => ({ ...view(r), person: { id: r.user_id, nickname: r.nickname ?? '' } })),
    };
  },

  async seen(userId: string): Promise<void> {
    await repo.markSeen(userId);
  },
};
