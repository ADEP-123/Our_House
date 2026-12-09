import { db, type Db } from '../config/database.js';
import type { Activity, Goal, Sex } from '../lib/fitness.js';

export type ShareMode = 'private' | 'groups' | 'members';

export interface FitnessProfileRow {
  user_id: string;
  sex: Sex;
  birth_date: string;
  height_cm: number;
  activity: Activity;
  units: 'metric' | 'imperial';
  goal: Goal;
  target_weight_kg: number | null;
  target_date: string | null;
  adjust_pct: number | null;
  goal_started_on: string;
  share_mode: ShareMode;
  share_numbers: boolean;
  add_training_kcal: boolean;
  weigh_every_days: number;
  weigh_weekday: number | null;
  weigh_hour: number;
  updated_at: Date;
}

export interface MeasurementRow {
  id: string;
  user_id: string;
  date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  neck_cm: number | null;
  hip_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  note: string | null;
}

export interface PersonRow {
  id: string;
  nickname: string;
  first_name: string | null;
  avatar_url: string | null;
  avatar_preset: string | null;
}

export interface ProfileData {
  sex: Sex;
  birthDate: string;
  heightCm: number;
  activity: Activity;
  units: 'metric' | 'imperial';
  goal: Goal;
  targetWeightKg: number | null;
  targetDate: string | null;
  adjustPct: number | null;
  goalStartedOn: string;
  shareMode: ShareMode;
  shareNumbers: boolean;
  addTrainingKcal: boolean;
  weighEveryDays: number;
  weighWeekday: number | null;
  weighHour: number;
}

export interface MeasurementData {
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  note: string | null;
}

const PERSON = 'u.id, u.nickname, u.first_name, u.avatar_url, u.avatar_preset';

export const fitnessRepository = {
  async findProfile(userId: string, conn: Db = db()): Promise<FitnessProfileRow | null> {
    const { rows } = await conn.query<FitnessProfileRow>('SELECT * FROM fitness_profiles WHERE user_id = $1', [userId]);
    return rows[0] ?? null;
  },

  async upsertProfile(userId: string, p: ProfileData, conn: Db): Promise<void> {
    await conn.query(
      `INSERT INTO fitness_profiles (user_id, sex, birth_date, height_cm, activity, units, goal, target_weight_kg, target_date,
                                     adjust_pct, goal_started_on, share_mode, share_numbers, weigh_every_days, weigh_weekday, weigh_hour,
                                     add_training_kcal)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       ON CONFLICT (user_id) DO UPDATE SET
         sex = EXCLUDED.sex, birth_date = EXCLUDED.birth_date, height_cm = EXCLUDED.height_cm, activity = EXCLUDED.activity,
         units = EXCLUDED.units, goal = EXCLUDED.goal, target_weight_kg = EXCLUDED.target_weight_kg, target_date = EXCLUDED.target_date,
         adjust_pct = EXCLUDED.adjust_pct, goal_started_on = EXCLUDED.goal_started_on, share_mode = EXCLUDED.share_mode,
         share_numbers = EXCLUDED.share_numbers, weigh_every_days = EXCLUDED.weigh_every_days, weigh_weekday = EXCLUDED.weigh_weekday,
         weigh_hour = EXCLUDED.weigh_hour, add_training_kcal = EXCLUDED.add_training_kcal, updated_at = now()`,
      [
        userId,
        p.sex,
        p.birthDate,
        p.heightCm,
        p.activity,
        p.units,
        p.goal,
        p.targetWeightKg,
        p.targetDate,
        p.adjustPct,
        p.goalStartedOn,
        p.shareMode,
        p.shareNumbers,
        p.weighEveryDays,
        p.weighWeekday,
        p.weighHour,
        p.addTrainingKcal,
      ],
    );
  },

  /** Objetivo y ajuste de calorías desde un programa de entrenamiento (con o sin borrar la meta de peso) */
  async setGoal(
    userId: string,
    g: { goal: string; adjustPct: number; clearTarget: boolean; goalStartedOn: string },
    conn: Db = db(),
  ): Promise<void> {
    await conn.query(
      `UPDATE fitness_profiles SET goal = $2, adjust_pct = $3, goal_started_on = $4,
              target_weight_kg = CASE WHEN $5 THEN NULL ELSE target_weight_kg END,
              target_date = CASE WHEN $5 THEN NULL ELSE target_date END, updated_at = now()
        WHERE user_id = $1`,
      [userId, g.goal, g.adjustPct, g.goalStartedOn, g.clearTarget],
    );
  },

  async setViewers(userId: string, viewerIds: string[], conn: Db): Promise<void> {
    await conn.query('DELETE FROM fitness_viewers WHERE owner_id = $1', [userId]);
    if (viewerIds.length) {
      await conn.query('INSERT INTO fitness_viewers (owner_id, viewer_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING', [userId, viewerIds]);
    }
  },

  async viewers(userId: string): Promise<string[]> {
    const { rows } = await db().query<{ viewer_id: string }>('SELECT viewer_id FROM fitness_viewers WHERE owner_id = $1', [userId]);
    return rows.map((r) => r.viewer_id);
  },

  async measurements(userId: string): Promise<MeasurementRow[]> {
    const { rows } = await db().query<MeasurementRow>('SELECT * FROM body_measurements WHERE user_id = $1 ORDER BY date', [userId]);
    return rows;
  },

  async findMeasurement(id: string): Promise<MeasurementRow | null> {
    const { rows } = await db().query<MeasurementRow>('SELECT * FROM body_measurements WHERE id = $1', [id]);
    return rows[0] ?? null;
  },

  /** Crea la medida; null si ya hay una ese día (UNIQUE persona + fecha) */
  async createMeasurement(userId: string, id: string, m: MeasurementData): Promise<MeasurementRow | null> {
    const { rows } = await db().query<MeasurementRow>(
      `INSERT INTO body_measurements (id, user_id, date, weight_kg, body_fat_pct, waist_cm, neck_cm, hip_cm, arm_cm, thigh_cm, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT DO NOTHING RETURNING *`,
      [id, userId, m.date, m.weightKg, m.bodyFatPct, m.waistCm, m.neckCm, m.hipCm, m.armCm, m.thighCm, m.note],
    );
    return rows[0] ?? null;
  },

  async updateMeasurement(id: string, m: MeasurementData): Promise<MeasurementRow> {
    const { rows } = await db().query<MeasurementRow>(
      `UPDATE body_measurements SET date = $2, weight_kg = $3, body_fat_pct = $4, waist_cm = $5, neck_cm = $6, hip_cm = $7,
              arm_cm = $8, thigh_cm = $9, note = $10, updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, m.date, m.weightKg, m.bodyFatPct, m.waistCm, m.neckCm, m.hipCm, m.armCm, m.thighCm, m.note],
    );
    return rows[0]!;
  },

  async deleteMeasurement(id: string): Promise<void> {
    await db().query('DELETE FROM body_measurements WHERE id = $1', [id]);
  },

  /** Personas con las que comparto al menos un grupo (para elegir con quién compartir) */
  async contacts(userId: string): Promise<PersonRow[]> {
    const { rows } = await db().query<PersonRow>(
      `SELECT DISTINCT ${PERSON}
         FROM family_members mine
         JOIN family_members other ON other.family_id = mine.family_id AND other.user_id <> mine.user_id
         JOIN users u ON u.id = other.user_id
        WHERE mine.user_id = $1
        ORDER BY u.nickname`,
      [userId],
    );
    return rows;
  },

  /** ¿Es supervisado (menor) en alguno de sus grupos? */
  async isSupervised(userId: string): Promise<boolean> {
    const { rowCount } = await db().query("SELECT 1 FROM family_members WHERE user_id = $1 AND role = 'supervised' LIMIT 1", [userId]);
    return (rowCount ?? 0) > 0;
  },

  /**
   * Perfiles que la persona puede ver y con qué nivel:
   * - numbers: lo comparten con cifras;
   * - progress: lo comparten solo en %, o es un supervisado de un grupo donde ella es líder (lo básico).
   * Siempre hace falta compartir un grupo hoy.
   */
  async visibleTo(viewerId: string): Promise<(PersonRow & { level: 'progress' | 'numbers'; timezone: string })[]> {
    const { rows } = await db().query<PersonRow & { level: 'progress' | 'numbers'; timezone: string }>(
      `SELECT ${PERSON}, u.timezone,
              CASE WHEN p.share_numbers AND (p.share_mode = 'groups' OR (p.share_mode = 'members' AND v.viewer_id IS NOT NULL))
                   THEN 'numbers' ELSE 'progress' END AS level
         FROM fitness_profiles p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN fitness_viewers v ON v.owner_id = p.user_id AND v.viewer_id = $1
        WHERE p.user_id <> $1
          AND EXISTS (SELECT 1 FROM family_members a JOIN family_members b ON b.family_id = a.family_id
                       WHERE a.user_id = $1 AND b.user_id = p.user_id)
          AND (p.share_mode = 'groups'
               OR (p.share_mode = 'members' AND v.viewer_id IS NOT NULL)
               OR EXISTS (SELECT 1 FROM family_members l JOIN family_members s ON s.family_id = l.family_id
                           WHERE l.user_id = $1 AND l.role = 'leader' AND s.user_id = p.user_id AND s.role = 'supervised'))
        ORDER BY u.nickname`,
      [viewerId],
    );
    return rows;
  },
};
