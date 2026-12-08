import { db } from '../config/database.js';

export type AchievementKind = 'record' | 'streak' | 'goal' | 'first_training' | 'logging' | 'challenge';

export interface AchievementRow {
  user_id: string;
  key: string;
  kind: AchievementKind;
  data: Record<string, unknown>;
  achieved_on: string;
  seen: boolean;
  nickname?: string;
}

const COLUMNS = "a.user_id, a.key, a.kind, a.data, to_char(a.achieved_on, 'YYYY-MM-DD') AS achieved_on, a.seen";

export const achievementsRepository = {
  /** Guarda un logro; false si ya lo tenía (cada clave una sola vez) */
  async grant(userId: string, key: string, kind: AchievementKind, data: object, date: string): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO achievements (user_id, key, kind, data, achieved_on) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING`,
      [userId, key, kind, JSON.stringify(data), date],
    );
    return rowCount === 1;
  },

  async has(userId: string, key: string): Promise<boolean> {
    const { rowCount } = await db().query('SELECT 1 FROM achievements WHERE user_id = $1 AND key = $2', [userId, key]);
    return rowCount === 1;
  },

  /** Los logros de la persona, del más reciente al más antiguo */
  async mine(userId: string): Promise<AchievementRow[]> {
    const { rows } = await db().query<AchievementRow>(
      `SELECT ${COLUMNS} FROM achievements a WHERE a.user_id = $1 ORDER BY a.achieved_on DESC, a.created_at DESC`,
      [userId],
    );
    return rows;
  },

  /** Logros recientes de otras personas (con su apodo) */
  async of(userIds: readonly string[], since: string): Promise<AchievementRow[]> {
    if (!userIds.length) return [];
    const { rows } = await db().query<AchievementRow>(
      `SELECT ${COLUMNS}, u.nickname FROM achievements a JOIN users u ON u.id = a.user_id
        WHERE a.user_id = ANY($1::uuid[]) AND a.achieved_on >= $2
        ORDER BY a.achieved_on DESC, a.created_at DESC LIMIT 40`,
      [userIds, since],
    );
    return rows;
  },

  async markSeen(userId: string): Promise<void> {
    await db().query('UPDATE achievements SET seen = true WHERE user_id = $1 AND NOT seen', [userId]);
  },
};
