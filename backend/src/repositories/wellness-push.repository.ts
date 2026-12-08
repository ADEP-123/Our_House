import { db } from '../config/database.js';

/** Preferencias de los avisos de Bienestar (columnas de users) */
export const WELLNESS_PUSH = {
  training: 'push_training',
  weigh: 'push_weigh',
  water: 'push_water',
  meals: 'push_meals',
  protein: 'push_protein',
  familyMeals: 'push_family_meals',
  weekSummary: 'push_week_summary',
  celebrations: 'push_celebrations',
  groupCelebrations: 'push_group_celebrations',
} as const;
export type WellnessPush = keyof typeof WELLNESS_PUSH;

export type WellnessTarget = {
  id: string;
  locale: 'es' | 'en';
  timezone: string;
  nickname: string;
  training_push_hour: number;
  hide_numbers: boolean;
} & Record<(typeof WELLNESS_PUSH)[WellnessPush], boolean>;

const HAS_DEVICE = 'EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = u.id)';
const COLUMNS = `u.id, u.locale, u.timezone, u.nickname, u.training_push_hour, u.hide_numbers, ${Object.values(WELLNESS_PUSH)
  .map((c) => `u.${c}`)
  .join(', ')}`;

export const wellnessPushRepository = {
  /** Personas con algún dispositivo (los avisos programados del cron) */
  async targets(): Promise<WellnessTarget[]> {
    const { rows } = await db().query<WellnessTarget>(`SELECT ${COLUMNS} FROM users u WHERE ${HAS_DEVICE}`);
    return rows;
  },

  /** De esos ids, quienes quieren ese aviso y tienen dispositivo */
  async wanting(ids: string[], kind: WellnessPush): Promise<WellnessTarget[]> {
    if (!ids.length) return [];
    const { rows } = await db().query<WellnessTarget>(
      `SELECT ${COLUMNS} FROM users u WHERE u.id = ANY($1::uuid[]) AND u.${WELLNESS_PUSH[kind]} AND ${HAS_DEVICE}`,
      [ids],
    );
    return rows;
  },

  /** Reserva el envío (una vez por clave); false si ya salió */
  async once(userId: string, key: string): Promise<boolean> {
    const { rowCount } = await db().query('INSERT INTO wellness_push_log (user_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      userId,
      key,
    ]);
    return rowCount === 1;
  },

  /** La rutina del plan activo para ese día de la semana (1 = lunes), con cuántos ejercicios tiene */
  async routineFor(userId: string, weekday: number): Promise<{ name: string; items: number } | null> {
    const { rows } = await db().query<{ name: string; items: number }>(
      `SELECT r.name, (SELECT count(*)::int FROM training_routine_items i WHERE i.routine_id = r.id) AS items
         FROM training_plans p
         JOIN training_plan_days d ON d.plan_id = p.id
         JOIN training_routines r ON r.id = d.routine_id
        WHERE p.owner_id = $1 AND p.active AND d.weekday = $2`,
      [userId, weekday],
    );
    return rows[0] ?? null;
  },

  async plannedDays(userId: string): Promise<number> {
    const { rows } = await db().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM training_plan_days d JOIN training_plans p ON p.id = d.plan_id
        WHERE p.owner_id = $1 AND p.active AND d.routine_id IS NOT NULL`,
      [userId],
    );
    return rows[0]!.n;
  },

  async sessions(userId: string, from: string, to: string): Promise<number> {
    const { rows } = await db().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM training_sessions WHERE owner_id = $1 AND date BETWEEN $2 AND $3',
      [userId, from, to],
    );
    return rows[0]!.n;
  },

  async lastWeighIn(userId: string): Promise<string | null> {
    const { rows } = await db().query<{ date: string | null }>(
      "SELECT to_char(max(date), 'YYYY-MM-DD') AS date FROM body_measurements WHERE user_id = $1 AND weight_kg IS NOT NULL",
      [userId],
    );
    return rows[0]?.date ?? null;
  },

  /** Quienes ven el progreso de la persona porque ella lo comparte (no los líderes que ven a un supervisado) */
  async progressViewers(ownerId: string): Promise<string[]> {
    const { rows } = await db().query<{ user_id: string }>(
      `SELECT DISTINCT b.user_id FROM fitness_profiles p
         JOIN family_members a ON a.user_id = p.user_id
         JOIN family_members b ON b.family_id = a.family_id AND b.user_id <> p.user_id
        WHERE p.user_id = $1
          AND (p.share_mode = 'groups'
               OR (p.share_mode = 'members'
                   AND EXISTS (SELECT 1 FROM fitness_viewers v WHERE v.owner_id = p.user_id AND v.viewer_id = b.user_id)))`,
      [ownerId],
    );
    return rows.map((r) => r.user_id);
  },
};
