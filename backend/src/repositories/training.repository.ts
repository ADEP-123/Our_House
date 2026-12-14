import { db, type Db } from '../config/database.js';
import type { PlanItem, PlanRoutine, Place, Weekday } from '../lib/training.js';

export interface PlanRow {
  id: string;
  owner_id: string;
  name: string;
  place: Place;
  warmup: boolean;
  active: boolean;
  deload_until: string | null;
  shared: boolean;
  program: string | null;
  ramp_start: string | null;
  updated_at: Date;
}

/** Plan compartido por alguien de mis grupos */
export interface SharedPlanRow extends PlanRow {
  owner_nickname: string;
}

export interface TrainingSettingsRow {
  calendar: boolean;
  reminder_hour: number;
}

export interface CalendarEventRow {
  weekday: number;
  event_id: string;
  payload_hash: string;
  start_date: string;
}

export interface PlanContent {
  routines: PlanRoutine[];
  days: Partial<Record<Weekday, string | null>>;
}

export interface PlanHeader {
  name: string;
  place: Place;
  warmup: boolean;
  shared: boolean;
}

/** Personas que comparten algún grupo conmigo hoy ($1 = yo, p.owner_id = la otra persona) */
const SAME_GROUP = `EXISTS (SELECT 1 FROM family_members a JOIN family_members b ON b.family_id = a.family_id
   WHERE a.user_id = $1 AND b.user_id = p.owner_id)`;

interface ItemRow {
  id: string;
  routine_id: string;
  kind: 'strength' | 'cardio';
  exercise_source: PlanItem['source'];
  exercise_id: string;
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  seconds: number | null;
  weight_kg: number | null;
  rest_s: number | null;
  minutes: number | null;
  distance_km: number | null;
}

export const trainingRepository = {
  async plans(userId: string): Promise<PlanRow[]> {
    const { rows } = await db().query<PlanRow>('SELECT * FROM training_plans WHERE owner_id = $1 ORDER BY active DESC, lower(name)', [
      userId,
    ]);
    return rows;
  },

  async plan(userId: string, id: string, client: Db = db()): Promise<PlanRow | null> {
    const { rows } = await client.query<PlanRow>('SELECT * FROM training_plans WHERE id = $1 AND owner_id = $2', [id, userId]);
    return rows[0] ?? null;
  },

  /** Rutinas (con sus ejercicios) y días de varios planes */
  async contents(planIds: string[]): Promise<Map<string, PlanContent>> {
    const out = new Map<string, PlanContent>(planIds.map((id) => [id, { routines: [], days: {} }]));
    if (!planIds.length) return out;
    const routines = await db().query<{ id: string; plan_id: string; name: string }>(
      'SELECT id, plan_id, name FROM training_routines WHERE plan_id = ANY($1) ORDER BY position',
      [planIds],
    );
    const items = await db().query<ItemRow>(
      `SELECT i.* FROM training_routine_items i JOIN training_routines r ON r.id = i.routine_id
        WHERE r.plan_id = ANY($1) ORDER BY i.position`,
      [planIds],
    );
    const days = await db().query<{ plan_id: string; weekday: Weekday; routine_id: string }>(
      'SELECT plan_id, weekday, routine_id FROM training_plan_days WHERE plan_id = ANY($1)',
      [planIds],
    );
    const byRoutine = new Map<string, PlanItem[]>();
    for (const i of items.rows) {
      const list = byRoutine.get(i.routine_id) ?? [];
      list.push({
        id: i.id,
        kind: i.kind,
        source: i.exercise_source,
        exerciseId: i.exercise_id,
        sets: i.sets,
        repsMin: i.reps_min,
        repsMax: i.reps_max,
        seconds: i.seconds,
        weightKg: i.weight_kg,
        restS: i.rest_s,
        minutes: i.minutes,
        distanceKm: i.distance_km,
      });
      byRoutine.set(i.routine_id, list);
    }
    for (const r of routines.rows) out.get(r.plan_id)!.routines.push({ id: r.id, name: r.name, items: byRoutine.get(r.id) ?? [] });
    for (const d of days.rows) out.get(d.plan_id)!.days[d.weekday] = d.routine_id;
    return out;
  },

  /** false si el id ya existe o el nombre ya está usado por la persona */
  async create(client: Db, userId: string, id: string, h: PlanHeader): Promise<boolean> {
    const { rowCount } = await client.query(
      `INSERT INTO training_plans (id, owner_id, name, place, warmup, shared) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [id, userId, h.name, h.place, h.warmup, h.shared],
    );
    return rowCount === 1;
  },

  async updateHeader(client: Db, id: string, h: PlanHeader): Promise<void> {
    await client.query('UPDATE training_plans SET name = $2, place = $3, warmup = $4, shared = $5, updated_at = now() WHERE id = $1', [
      id,
      h.name,
      h.place,
      h.warmup,
      h.shared,
    ]);
  },

  /** Programa con el que se creó y, en la recuperación, desde cuándo sube el volumen */
  async setProgram(client: Db, id: string, program: string, rampStart: string | null): Promise<void> {
    await client.query('UPDATE training_plans SET program = $2, ramp_start = $3 WHERE id = $1', [id, program, rampStart]);
  },

  /** Planes que comparten las personas de mis grupos */
  async sharedWithMe(userId: string): Promise<SharedPlanRow[]> {
    const { rows } = await db().query<SharedPlanRow>(
      `SELECT p.*, u.nickname AS owner_nickname FROM training_plans p JOIN users u ON u.id = p.owner_id
        WHERE p.shared AND p.owner_id <> $1 AND ${SAME_GROUP}
        ORDER BY lower(u.nickname), lower(p.name)`,
      [userId],
    );
    return rows;
  },

  async findShared(userId: string, id: string): Promise<SharedPlanRow | null> {
    const { rows } = await db().query<SharedPlanRow>(
      `SELECT p.*, u.nickname AS owner_nickname FROM training_plans p JOIN users u ON u.id = p.owner_id
        WHERE p.id = $2 AND p.shared AND p.owner_id <> $1 AND ${SAME_GROUP}`,
      [userId, id],
    );
    return rows[0] ?? null;
  },

  async active(userId: string): Promise<PlanRow | null> {
    const { rows } = await db().query<PlanRow>('SELECT * FROM training_plans WHERE owner_id = $1 AND active', [userId]);
    return rows[0] ?? null;
  },

  async settings(userId: string): Promise<TrainingSettingsRow> {
    const { rows } = await db().query<TrainingSettingsRow>('SELECT calendar, reminder_hour FROM training_settings WHERE user_id = $1', [
      userId,
    ]);
    return rows[0] ?? { calendar: false, reminder_hour: 20 };
  },

  async setSettings(userId: string, s: TrainingSettingsRow): Promise<void> {
    await db().query(
      `INSERT INTO training_settings (user_id, calendar, reminder_hour) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET calendar = EXCLUDED.calendar, reminder_hour = EXCLUDED.reminder_hour`,
      [userId, s.calendar, s.reminder_hour],
    );
  },

  async calendarEvents(userId: string): Promise<CalendarEventRow[]> {
    const { rows } = await db().query<CalendarEventRow>(
      'SELECT weekday, event_id, payload_hash, start_date FROM training_calendar_events WHERE user_id = $1',
      [userId],
    );
    return rows;
  },

  async saveCalendarEvent(userId: string, e: CalendarEventRow): Promise<void> {
    await db().query(
      `INSERT INTO training_calendar_events (user_id, weekday, event_id, payload_hash, start_date) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, weekday) DO UPDATE SET event_id = EXCLUDED.event_id, payload_hash = EXCLUDED.payload_hash, start_date = EXCLUDED.start_date`,
      [userId, e.weekday, e.event_id, e.payload_hash, e.start_date],
    );
  },

  async deleteCalendarEvent(userId: string, weekday: number): Promise<void> {
    await db().query('DELETE FROM training_calendar_events WHERE user_id = $1 AND weekday = $2', [userId, weekday]);
  },

  /** Reemplaza rutinas, ejercicios y días del plan */
  async replaceContent(client: Db, planId: string, c: PlanContent): Promise<void> {
    await client.query('DELETE FROM training_routines WHERE plan_id = $1', [planId]);
    for (const [pos, r] of c.routines.entries()) {
      await client.query('INSERT INTO training_routines (id, plan_id, name, position) VALUES ($1, $2, $3, $4)', [
        r.id,
        planId,
        r.name,
        pos,
      ]);
      for (const [ipos, i] of r.items.entries()) {
        await client.query(
          `INSERT INTO training_routine_items (id, routine_id, position, kind, exercise_source, exercise_id, sets, reps_min, reps_max,
                                               seconds, weight_kg, rest_s, minutes, distance_km)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [i.id, r.id, ipos, i.kind, i.source, i.exerciseId, i.sets, i.repsMin, i.repsMax, i.seconds, i.weightKg, i.restS, i.minutes, i.distanceKm],
        );
      }
    }
    for (const [day, routineId] of Object.entries(c.days)) {
      if (!routineId) continue;
      await client.query('INSERT INTO training_plan_days (plan_id, weekday, routine_id) VALUES ($1, $2, $3)', [
        planId,
        Number(day),
        routineId,
      ]);
    }
    await client.query('UPDATE training_plans SET updated_at = now() WHERE id = $1', [planId]);
  },

  /** Ids de rutinas o ejercicios que ya existen en otro plan (no se pueden reusar) */
  async idsElsewhere(planId: string, routineIds: string[], itemIds: string[]): Promise<boolean> {
    const { rowCount } = await db().query(
      `SELECT 1 FROM training_routines WHERE id = ANY($2) AND plan_id <> $1
       UNION ALL
       SELECT 1 FROM training_routine_items i JOIN training_routines r ON r.id = i.routine_id WHERE i.id = ANY($3) AND r.plan_id <> $1
       LIMIT 1`,
      [planId, routineIds, itemIds],
    );
    return (rowCount ?? 0) > 0;
  },

  async nameTaken(userId: string, name: string, exceptId: string | null): Promise<boolean> {
    const { rowCount } = await db().query(
      'SELECT 1 FROM training_plans WHERE owner_id = $1 AND lower(name) = lower($2) AND id IS DISTINCT FROM $3',
      [userId, name, exceptId],
    );
    return (rowCount ?? 0) > 0;
  },

  async count(userId: string): Promise<number> {
    const { rows } = await db().query<{ n: number }>('SELECT count(*)::int AS n FROM training_plans WHERE owner_id = $1', [userId]);
    return rows[0]!.n;
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM training_plans WHERE id = $1', [id]);
  },

  /** Deja activo solo este plan (o ninguno con id null) */
  async activate(client: Db, userId: string, id: string | null): Promise<void> {
    await client.query('UPDATE training_plans SET active = false WHERE owner_id = $1 AND active', [userId]);
    if (id) await client.query('UPDATE training_plans SET active = true WHERE id = $1 AND owner_id = $2', [id, userId]);
  },

  /**
   * Sube el peso, las repeticiones o los segundos de un ejercicio de fuerza del plan (sugerencia aceptada).
   * Las repeticiones solo cambian en uno por repeticiones y los segundos en uno por tiempo. false si no existe.
   */
  async progressItem(
    planId: string,
    itemId: string,
    p: { weightKg?: number; repsMin?: number; repsMax?: number | null; seconds?: number },
  ): Promise<boolean> {
    const { rowCount } = await db().query(
      `UPDATE training_routine_items i
          SET weight_kg = coalesce($3, weight_kg),
              reps_min = CASE WHEN $4::int IS NULL OR i.seconds IS NOT NULL THEN reps_min ELSE $4 END,
              reps_max = CASE WHEN $4::int IS NULL OR i.seconds IS NOT NULL THEN reps_max ELSE $5 END,
              seconds = CASE WHEN i.seconds IS NULL THEN NULL ELSE coalesce($6, i.seconds) END
         FROM training_routines r
        WHERE i.id = $2 AND i.routine_id = r.id AND r.plan_id = $1 AND i.kind = 'strength'`,
      [planId, itemId, p.weightKg ?? null, p.repsMin ?? null, p.repsMax ?? null, p.seconds ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async setDeload(id: string, until: string | null): Promise<void> {
    await db().query('UPDATE training_plans SET deload_until = $2 WHERE id = $1', [id, until]);
  },

  async minimums(userId: string): Promise<Record<string, number>> {
    const { rows } = await db().query<{ muscle: string; min_sets: number }>(
      'SELECT muscle, min_sets FROM training_muscle_minimums WHERE user_id = $1',
      [userId],
    );
    return Object.fromEntries(rows.map((r) => [r.muscle, r.min_sets]));
  },

  /** Guarda solo los que difieren del valor de la app (los demás se borran) */
  async setMinimums(client: Db, userId: string, changed: Record<string, number>): Promise<void> {
    await client.query('DELETE FROM training_muscle_minimums WHERE user_id = $1', [userId]);
    for (const [muscle, n] of Object.entries(changed)) {
      await client.query('INSERT INTO training_muscle_minimums (user_id, muscle, min_sets) VALUES ($1, $2, $3)', [userId, muscle, n]);
    }
  },
};
