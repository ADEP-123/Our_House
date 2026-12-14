import { db, type Db } from '../config/database.js';
import { bestOf, type Best, type ExerciseSource } from '../lib/training.js';

export interface SessionSet {
  id: string;
  done: boolean;
  weightKg: number | null;
  reps: number | null;
  /** Por tiempo: lo que se aguantó */
  seconds: number | null;
  effort: number | null;
  minutes: number | null;
  distanceKm: number | null;
}

export interface SessionExercise {
  id: string;
  kind: 'strength' | 'cardio';
  source: ExerciseSource;
  exerciseId: string;
  planItemId: string | null;
  targetSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetSeconds: number | null;
  restS: number | null;
  sets: SessionSet[];
}

export interface SessionData {
  planId: string | null;
  routineId: string | null;
  routineName: string | null;
  date: string;
  startedAt: string | null;
  endedAt: string | null;
  status: 'done' | 'partial';
  loggedLater: boolean;
  factor: number;
  exercises: SessionExercise[];
}

export interface SessionRow {
  id: string;
  owner_id: string;
  plan_id: string | null;
  routine_id: string | null;
  routine_name: string | null;
  date: string;
  started_at: Date | null;
  ended_at: Date | null;
  status: 'done' | 'partial';
  logged_later: boolean;
  factor: number;
  kcal: number | null;
  created_at: Date;
  updated_at: Date;
}

/** Resumen para el historial */
export interface SessionSummaryRow extends SessionRow {
  exercises: number;
  sets_done: number;
  sets_total: number;
  volume_kg: number;
  cardio_minutes: number;
}

interface ExerciseRow {
  id: string;
  session_id: string;
  kind: 'strength' | 'cardio';
  exercise_source: ExerciseSource;
  exercise_id: string;
  plan_item_id: string | null;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_seconds: number | null;
  rest_s: number | null;
}

interface SetRow {
  id: string;
  exercise_id: string;
  done: boolean;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  effort: number | null;
  minutes: number | null;
  distance_km: number | null;
}

const toSet = (s: SetRow): SessionSet => ({
  id: s.id,
  done: s.done,
  weightKg: s.weight_kg,
  reps: s.reps,
  seconds: s.seconds,
  effort: s.effort,
  minutes: s.minutes,
  distanceKm: s.distance_km,
});

export const trainingSessionsRepository = {
  async find(id: string): Promise<SessionRow | null> {
    const { rows } = await db().query<SessionRow>('SELECT * FROM training_sessions WHERE id = $1', [id]);
    return rows[0] ?? null;
  },

  /** Sesiones de la persona entre dos fechas (incluidas), la más reciente primero, con totales */
  async list(userId: string, from: string, to: string): Promise<SessionSummaryRow[]> {
    const { rows } = await db().query<SessionSummaryRow>(
      `SELECT s.*,
              (SELECT count(*)::int FROM training_session_exercises e WHERE e.session_id = s.id) AS exercises,
              count(t.id) FILTER (WHERE t.done)::int AS sets_done,
              count(t.id)::int AS sets_total,
              coalesce(sum(t.weight_kg * t.reps) FILTER (WHERE t.done AND e.kind = 'strength'), 0)::float AS volume_kg,
              coalesce(sum(t.minutes) FILTER (WHERE t.done AND e.kind = 'cardio'), 0)::float AS cardio_minutes
         FROM training_sessions s
         LEFT JOIN training_session_exercises e ON e.session_id = s.id
         LEFT JOIN training_sets t ON t.exercise_id = e.id
        WHERE s.owner_id = $1 AND s.date BETWEEN $2 AND $3
        GROUP BY s.id
        ORDER BY s.date DESC, s.started_at DESC NULLS LAST, s.created_at DESC`,
      [userId, from, to],
    );
    return rows;
  },

  async exercises(sessionId: string): Promise<SessionExercise[]> {
    const ex = await db().query<ExerciseRow>('SELECT * FROM training_session_exercises WHERE session_id = $1 ORDER BY position', [
      sessionId,
    ]);
    const sets = await db().query<SetRow>(
      `SELECT t.* FROM training_sets t JOIN training_session_exercises e ON e.id = t.exercise_id
        WHERE e.session_id = $1 ORDER BY t.position`,
      [sessionId],
    );
    return ex.rows.map((e) => ({
      id: e.id,
      kind: e.kind,
      source: e.exercise_source,
      exerciseId: e.exercise_id,
      planItemId: e.plan_item_id,
      targetSets: e.target_sets,
      targetRepsMin: e.target_reps_min,
      targetRepsMax: e.target_reps_max,
      targetSeconds: e.target_seconds,
      restS: e.rest_s,
      sets: sets.rows.filter((s) => s.exercise_id === e.id).map(toSet),
    }));
  },

  /** Ids de ejercicios o series que ya existen en otra sesión */
  async idsElsewhere(sessionId: string, exerciseIds: string[], setIds: string[]): Promise<boolean> {
    const { rowCount } = await db().query(
      `SELECT 1 FROM training_session_exercises WHERE id = ANY($2) AND session_id <> $1
       UNION ALL
       SELECT 1 FROM training_sets t JOIN training_session_exercises e ON e.id = t.exercise_id
        WHERE t.id = ANY($3) AND e.session_id <> $1
       LIMIT 1`,
      [sessionId, exerciseIds, setIds],
    );
    return (rowCount ?? 0) > 0;
  },

  /** Crea o reemplaza la sesión completa */
  async save(client: Db, userId: string, id: string, s: SessionData, kcal: number | null): Promise<void> {
    await client.query(
      `INSERT INTO training_sessions (id, owner_id, plan_id, routine_id, routine_name, date, started_at, ended_at, status, logged_later, factor, kcal)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET plan_id = EXCLUDED.plan_id, routine_id = EXCLUDED.routine_id, routine_name = EXCLUDED.routine_name,
         date = EXCLUDED.date, started_at = EXCLUDED.started_at, ended_at = EXCLUDED.ended_at, status = EXCLUDED.status,
         logged_later = EXCLUDED.logged_later, factor = EXCLUDED.factor, kcal = EXCLUDED.kcal, updated_at = now()`,
      [id, userId, s.planId, s.routineId, s.routineName, s.date, s.startedAt, s.endedAt, s.status, s.loggedLater, s.factor, kcal],
    );
    await client.query('DELETE FROM training_session_exercises WHERE session_id = $1', [id]);
    for (const [pos, e] of s.exercises.entries()) {
      await client.query(
        `INSERT INTO training_session_exercises (id, session_id, position, kind, exercise_source, exercise_id, plan_item_id,
                                                 target_sets, target_reps_min, target_reps_max, target_seconds, rest_s)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [e.id, id, pos, e.kind, e.source, e.exerciseId, e.planItemId, e.targetSets, e.targetRepsMin, e.targetRepsMax, e.targetSeconds, e.restS],
      );
      for (const [spos, t] of e.sets.entries()) {
        await client.query(
          `INSERT INTO training_sets (id, exercise_id, position, done, weight_kg, reps, seconds, effort, minutes, distance_km)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [t.id, e.id, spos, t.done, t.weightKg, t.reps, t.seconds, t.effort, t.minutes, t.distanceKm],
        );
      }
    }
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM training_sessions WHERE id = $1', [id]);
  },

  /**
   * La última vez que hice cada ejercicio (con al menos una serie hecha), sin contar una sesión:
   * para precargar peso y repeticiones y mostrar "la vez pasada" al lado de cada serie.
   */
  async last(
    userId: string,
    keys: { source: string; id: string }[],
    exceptSession: string | null,
  ): Promise<{ source: string; exerciseId: string; date: string; sets: SessionSet[] }[]> {
    if (!keys.length) return [];
    const { rows } = await db().query<{ id: string; source: string; exercise_id: string; date: string }>(
      `SELECT DISTINCT ON (e.exercise_source, e.exercise_id) e.id, e.exercise_source AS source, e.exercise_id, s.date
         FROM training_session_exercises e JOIN training_sessions s ON s.id = e.session_id
        WHERE s.owner_id = $1 AND s.id IS DISTINCT FROM $2
          AND (e.exercise_source || ':' || e.exercise_id) = ANY($3)
          AND EXISTS (SELECT 1 FROM training_sets t WHERE t.exercise_id = e.id AND t.done)
        ORDER BY e.exercise_source, e.exercise_id, s.date DESC, s.started_at DESC NULLS LAST, s.created_at DESC`,
      [userId, exceptSession, keys.map((k) => `${k.source}:${k.id}`)],
    );
    if (!rows.length) return [];
    const sets = await db().query<SetRow>('SELECT * FROM training_sets WHERE exercise_id = ANY($1) ORDER BY position', [
      rows.map((r) => r.id),
    ]);
    return rows.map((r) => ({
      source: r.source,
      exerciseId: r.exercise_id,
      date: r.date,
      sets: sets.rows.filter((s) => s.exercise_id === r.id && s.done).map(toSet),
    }));
  },

  /**
   * Mejores marcas de cada ejercicio ("source:id"), sin contar una sesión y, si se pide, solo de las sesiones
   * anteriores a un momento (fecha y hora de inicio). Sin historial, el ejercicio no aparece.
   */
  async bests(
    userId: string,
    keys: string[],
    opts: { except?: string | null; before?: { date: string; at: Date } },
  ): Promise<Map<string, Best>> {
    if (!keys.length) return new Map();
    const { rows } = await db().query<{ key: string; weight_kg: number | null; reps: number | null; seconds: number | null }>(
      `SELECT e.exercise_source || ':' || e.exercise_id AS key, t.weight_kg, t.reps, t.seconds
         FROM training_sets t
         JOIN training_session_exercises e ON e.id = t.exercise_id
         JOIN training_sessions s ON s.id = e.session_id
        WHERE s.owner_id = $1 AND (e.exercise_source || ':' || e.exercise_id) = ANY($2) AND t.done AND (t.reps > 0 OR t.seconds > 0)
          AND s.id IS DISTINCT FROM $3
          AND ($4::date IS NULL OR (s.date, coalesce(s.started_at, s.created_at)) < ($4::date, $5::timestamptz))
        GROUP BY 1, 2, 3, 4`,
      [userId, keys, opts.except ?? null, opts.before?.date ?? null, opts.before?.at ?? null],
    );
    const out = new Map<string, Best>();
    for (const r of rows) out.set(r.key, bestOf([{ done: true, weightKg: r.weight_kg, reps: r.reps, seconds: r.seconds }], out.get(r.key)));
    return out;
  },

  /** Series hechas de fuerza por ejercicio entre dos fechas (para el volumen real de la semana) */
  async doneSets(userId: string, from: string, to: string): Promise<{ source: ExerciseSource; exerciseId: string; sets: number }[]> {
    const { rows } = await db().query<{ exercise_source: ExerciseSource; exercise_id: string; sets: number }>(
      `SELECT e.exercise_source, e.exercise_id, count(*)::int AS sets
         FROM training_sets t
         JOIN training_session_exercises e ON e.id = t.exercise_id
         JOIN training_sessions s ON s.id = e.session_id
        WHERE s.owner_id = $1 AND s.date BETWEEN $2 AND $3 AND t.done AND e.kind = 'strength'
        GROUP BY 1, 2`,
      [userId, from, to],
    );
    return rows.map((r) => ({ source: r.exercise_source, exerciseId: r.exercise_id, sets: r.sets }));
  },

  async notes(userId: string): Promise<{ source: string; exerciseId: string; note: string }[]> {
    const { rows } = await db().query<{ exercise_source: string; exercise_id: string; note: string }>(
      'SELECT exercise_source, exercise_id, note FROM training_exercise_notes WHERE user_id = $1',
      [userId],
    );
    return rows.map((r) => ({ source: r.exercise_source, exerciseId: r.exercise_id, note: r.note }));
  },

  /** Guarda la nota del ejercicio (vacía = se borra) */
  async setNote(userId: string, source: string, exerciseId: string, note: string | null): Promise<void> {
    if (!note) {
      await db().query('DELETE FROM training_exercise_notes WHERE user_id = $1 AND exercise_source = $2 AND exercise_id = $3', [
        userId,
        source,
        exerciseId,
      ]);
      return;
    }
    await db().query(
      `INSERT INTO training_exercise_notes (user_id, exercise_source, exercise_id, note) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, exercise_source, exercise_id) DO UPDATE SET note = EXCLUDED.note, updated_at = now()`,
      [userId, source, exerciseId, note],
    );
  },
};
