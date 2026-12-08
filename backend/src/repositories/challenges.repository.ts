import { db } from '../config/database.js';

export const CHALLENGE_METRICS = ['training_days', 'cardio_minutes', 'logged_days', 'water_days', 'strength_sets'] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export interface ChallengeRow {
  id: string;
  family_id: string;
  created_by: string | null;
  title: string;
  metric: ChallengeMetric;
  target: number;
  starts_on: string;
  ends_on: string;
  notified_half: boolean;
  notified_done: boolean;
}

export interface ChallengeData {
  title: string;
  metric: ChallengeMetric;
  target: number;
  startsOn: string;
  endsOn: string;
}

export interface MemberRow {
  id: string;
  nickname: string;
  avatar_url: string | null;
  avatar_preset: string | null;
  timezone: string;
  role: string;
}

const COLUMNS = `c.id, c.family_id, c.created_by, c.title, c.metric, c.target,
  to_char(c.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(c.ends_on, 'YYYY-MM-DD') AS ends_on, c.notified_half, c.notified_done`;

/** Lo que suma cada persona a un reto entre dos fechas ($1 persona, $2 desde, $3 hasta, $4 meta de agua) */
const AMOUNT: Record<ChallengeMetric, string> = {
  training_days: 'SELECT count(DISTINCT date)::int AS n FROM training_sessions WHERE owner_id = $1 AND date BETWEEN $2 AND $3',
  cardio_minutes: `SELECT coalesce(sum(t.minutes), 0)::int AS n FROM training_sets t
     JOIN training_session_exercises e ON e.id = t.exercise_id JOIN training_sessions s ON s.id = e.session_id
    WHERE s.owner_id = $1 AND s.date BETWEEN $2 AND $3 AND t.done AND e.kind = 'cardio'`,
  strength_sets: `SELECT count(*)::int AS n FROM training_sets t
     JOIN training_session_exercises e ON e.id = t.exercise_id JOIN training_sessions s ON s.id = e.session_id
    WHERE s.owner_id = $1 AND s.date BETWEEN $2 AND $3 AND t.done AND t.reps > 0 AND e.kind = 'strength'`,
  logged_days: 'SELECT count(DISTINCT date)::int AS n FROM food_log WHERE user_id = $1 AND date BETWEEN $2 AND $3',
  water_days: 'SELECT count(*)::int AS n FROM nutrition_days WHERE user_id = $1 AND date BETWEEN $2 AND $3 AND water_ml >= $4',
};

export const challengesRepository = {
  /** Retos del grupo que no terminaron hace más de `since` */
  async list(familyId: string, since: string): Promise<ChallengeRow[]> {
    const { rows } = await db().query<ChallengeRow>(
      `SELECT ${COLUMNS} FROM challenges c WHERE c.family_id = $1 AND c.ends_on >= $2 ORDER BY c.ends_on < now()::date, c.starts_on, c.created_at`,
      [familyId, since],
    );
    return rows;
  },

  async find(id: string): Promise<ChallengeRow | null> {
    const { rows } = await db().query<ChallengeRow>(`SELECT ${COLUMNS} FROM challenges c WHERE c.id = $1`, [id]);
    return rows[0] ?? null;
  },

  /** Retos sin terminar de un grupo (sin contar uno) */
  async countOpen(familyId: string, today: string, except: string): Promise<number> {
    const { rows } = await db().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM challenges WHERE family_id = $1 AND ends_on >= $2 AND id <> $3',
      [familyId, today, except],
    );
    return rows[0]!.n;
  },

  /** Crea o cambia; false si el id es de otro grupo */
  async save(id: string, familyId: string, userId: string, d: ChallengeData): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO challenges (id, family_id, created_by, title, metric, target, starts_on, ends_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET title = $4, metric = $5, target = $6, starts_on = $7, ends_on = $8,
              notified_half = CASE WHEN challenges.target = $6 AND challenges.metric = $5 THEN challenges.notified_half ELSE false END,
              notified_done = CASE WHEN challenges.target = $6 AND challenges.metric = $5 THEN challenges.notified_done ELSE false END
        WHERE challenges.family_id = $2`,
      [id, familyId, userId, d.title, d.metric, d.target, d.startsOn, d.endsOn],
    );
    return rowCount === 1;
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM challenges WHERE id = $1', [id]);
  },

  async setJoined(id: string, userId: string, joined: boolean): Promise<void> {
    await db().query(
      joined
        ? 'DELETE FROM challenge_optouts WHERE challenge_id = $1 AND user_id = $2'
        : 'INSERT INTO challenge_optouts (challenge_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [id, userId],
    );
  },

  /** Los del grupo */
  async members(familyId: string): Promise<MemberRow[]> {
    const { rows } = await db().query<MemberRow>(
      `SELECT u.id, u.nickname, u.avatar_url, u.avatar_preset, u.timezone, m.role FROM family_members m JOIN users u ON u.id = m.user_id
        WHERE m.family_id = $1 ORDER BY u.nickname`,
      [familyId],
    );
    return rows;
  },

  async optouts(ids: readonly string[]): Promise<{ challenge_id: string; user_id: string }[]> {
    if (!ids.length) return [];
    const { rows } = await db().query<{ challenge_id: string; user_id: string }>(
      'SELECT challenge_id, user_id FROM challenge_optouts WHERE challenge_id = ANY($1::uuid[])',
      [ids],
    );
    return rows;
  },

  async amount(metric: ChallengeMetric, userId: string, from: string, to: string, waterGoal: number): Promise<number> {
    const { rows } = await db().query<{ n: number }>(
      AMOUNT[metric],
      metric === 'water_days' ? [userId, from, to, waterGoal] : [userId, from, to],
    );
    return rows[0]!.n;
  },

  /** Retos en curso o recién terminados que aún no avisaron que se cumplieron */
  async pending(since: string): Promise<(ChallengeRow & { timezone: string })[]> {
    const { rows } = await db().query<ChallengeRow & { timezone: string }>(
      `SELECT ${COLUMNS}, coalesce(u.timezone, 'UTC') AS timezone FROM challenges c LEFT JOIN users u ON u.id = c.created_by
        WHERE NOT c.notified_done AND c.ends_on >= $1`,
      [since],
    );
    return rows;
  },

  async markNotified(id: string, stage: 'half' | 'done'): Promise<void> {
    await db().query(`UPDATE challenges SET ${stage === 'half' ? 'notified_half' : 'notified_done'} = true WHERE id = $1`, [id]);
  },
};
