import { badRequest, conflict, notFound } from '../lib/http-error.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import {
  challengesRepository as repo,
  type ChallengeData,
  type ChallengeMetric,
  type ChallengeRow,
  type MemberRow,
} from '../repositories/challenges.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { achievementsService } from './achievements.service.js';
import { requireLeader, requireMember } from './families.service.js';
import { nutritionService } from './nutrition.service.js';
import { wellnessPushService, type Locale } from './wellness-push.service.js';

/** Retos sin terminar por grupo */
export const MAX_OPEN = 3;
/** Largo máximo de un reto (días) */
export const MAX_DAYS = 92;
/** Los retos terminados se siguen viendo este tiempo (días) */
const SHOW_ENDED_DAYS = 30;

const UNITS: Record<ChallengeMetric, Record<Locale, (n: string) => string>> = {
  training_days: { es: (n) => `${n} entrenamientos`, en: (n) => `${n} workouts` },
  cardio_minutes: { es: (n) => `${n} min de cardio`, en: (n) => `${n} cardio min` },
  logged_days: { es: (n) => `${n} días anotando`, en: (n) => `${n} days logging` },
  water_days: { es: (n) => `${n} días con el agua en la meta`, en: (n) => `${n} days on water goal` },
  strength_sets: { es: (n) => `${n} series`, en: (n) => `${n} sets` },
};

const today = async (userId: string) => todayIn((await usersRepository.findById(userId))?.timezone ?? 'UTC');

/** Lo que lleva cada participante (todos los del grupo salvo quienes se salieron) hasta hoy */
async function progressOf(c: ChallengeRow, members: readonly MemberRow[], out: ReadonlySet<string>, now: string) {
  const to = c.ends_on < now ? c.ends_on : now;
  const started = c.starts_on <= now;
  const people = await Promise.all(
    members.map(async (m) => {
      const joined = !out.has(m.id);
      const water = c.metric === 'water_days' ? (await nutritionService.goals(m.id)).waterGoal : 0;
      const amount = joined && started ? await repo.amount(c.metric, m.id, c.starts_on, to, water) : 0;
      return { id: m.id, nickname: m.nickname, avatarUrl: m.avatar_url, avatarPreset: m.avatar_preset, joined, amount };
    }),
  );
  const total = people.reduce((n, p) => n + p.amount, 0);
  return { total, people: people.sort((a, b) => Number(b.joined) - Number(a.joined) || b.amount - a.amount) };
}

function check(d: ChallengeData, now: string): void {
  const fields: Record<string, string> = {};
  if (d.endsOn < d.startsOn) fields.endsOn = 'CHALLENGE_DATES';
  else if (d.endsOn < now) fields.endsOn = 'CHALLENGE_ENDED';
  else if (d.endsOn > addDays(d.startsOn, MAX_DAYS - 1)) fields.endsOn = 'CHALLENGE_TOO_LONG';
  if (Object.keys(fields).length) throw badRequest('VALIDATION', { fields });
}

async function mine(familyId: string, id: string): Promise<ChallengeRow> {
  const c = await repo.find(id);
  if (!c || c.family_id !== familyId) throw notFound('CHALLENGE_NOT_FOUND');
  return c;
}

/**
 * Retos de grupo: una meta común (entrenamientos, minutos de cardio, días anotando, días con el agua en la meta o
 * series) entre todos los del grupo que no se salieron. Los crean los líderes; se ven solo días, minutos o series.
 */
export const challengesService = {
  async list(familyId: string, userId: string) {
    const role = await requireMember(familyId, userId);
    const now = await today(userId);
    const [rows, members] = await Promise.all([repo.list(familyId, addDays(now, -SHOW_ENDED_DAYS)), repo.members(familyId)]);
    const optouts = await repo.optouts(rows.map((r) => r.id));
    const challenges = await Promise.all(
      rows.map(async (c) => {
        const out = new Set(optouts.filter((o) => o.challenge_id === c.id).map((o) => o.user_id));
        const { total, people } = await progressOf(c, members, out, now);
        return {
          id: c.id,
          title: c.title,
          metric: c.metric,
          target: c.target,
          startsOn: c.starts_on,
          endsOn: c.ends_on,
          status: c.starts_on > now ? 'upcoming' : c.ends_on < now ? 'ended' : 'active',
          total,
          done: total >= c.target,
          joined: !out.has(userId),
          people,
        };
      }),
    );
    return { today: now, canManage: role === 'leader', challenges };
  },

  async save(familyId: string, userId: string, id: string, data: ChallengeData) {
    await requireLeader(familyId, userId);
    const now = await today(userId);
    check(data, now);
    if ((await repo.countOpen(familyId, now, id)) >= MAX_OPEN) throw conflict('CHALLENGE_LIMIT');
    if (!(await repo.save(id, familyId, userId, data))) throw conflict('CHALLENGE_ID_TAKEN');
    return this.list(familyId, userId);
  },

  async remove(familyId: string, userId: string, id: string) {
    await requireLeader(familyId, userId);
    await mine(familyId, id);
    await repo.remove(id);
    return this.list(familyId, userId);
  },

  async join(familyId: string, userId: string, id: string, joined: boolean) {
    await requireMember(familyId, userId);
    await mine(familyId, id);
    await repo.setJoined(id, userId, joined);
    return this.list(familyId, userId);
  },

  /** Cron: aviso al grupo a la mitad y al cumplirse; al cumplirse, el logro de cada participante */
  async run(): Promise<number> {
    let sent = 0;
    for (const c of await repo.pending(addDays(todayIn('UTC'), -2))) {
      const now = todayIn(c.timezone);
      if (c.starts_on > now) continue;
      const members = await repo.members(c.family_id);
      const out = new Set((await repo.optouts([c.id])).map((o) => o.user_id));
      const { total, people } = await progressOf(c, members, out, now);
      const ids = people.filter((p) => p.joined).map((p) => p.id);
      const info = { id: c.id, title: c.title, done: total, target: c.target, unit: (l: Locale, n: string) => UNITS[c.metric][l](n) };
      if (total >= c.target) {
        await repo.markNotified(c.id, 'done');
        await achievementsService.fromChallenge(ids, c, now);
        await wellnessPushService.challenge(ids, info, 'done');
        sent++;
      } else if (!c.notified_half && total * 2 >= c.target && c.ends_on >= now) {
        await repo.markNotified(c.id, 'half');
        await wellnessPushService.challenge(ids, info, 'half');
        sent++;
      }
    }
    return sent;
  },
};
