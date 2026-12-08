import { db } from '../config/database.js';
import type { DoneSet } from '../lib/progress.js';

const dates = async (sql: string, userId: string): Promise<string[]> =>
  (await db().query<{ date: string }>(sql, [userId])).rows.map((r) => r.date);

/** Consultas del dashboard de progreso (todo de la persona) */
export const progressRepository = {
  /** Días con algún entrenamiento registrado */
  trainedDates: (userId: string) =>
    dates("SELECT DISTINCT to_char(date, 'YYYY-MM-DD') AS date FROM training_sessions WHERE owner_id = $1 ORDER BY 1", userId),

  /** La primera sesión de cada día desde una fecha (el calendario abre esa sesión) */
  async firstSessions(userId: string, from: string): Promise<{ date: string; sessionId: string }[]> {
    const { rows } = await db().query<{ date: string; session_id: string }>(
      `SELECT DISTINCT ON (date) to_char(date, 'YYYY-MM-DD') AS date, id AS session_id FROM training_sessions
        WHERE owner_id = $1 AND date >= $2 ORDER BY date, coalesce(started_at, created_at)`,
      [userId, from],
    );
    return rows.map((r) => ({ date: r.date, sessionId: r.session_id }));
  },

  /** Días con algo anotado en el registro de comidas */
  loggedDates: (userId: string) =>
    dates("SELECT DISTINCT to_char(date, 'YYYY-MM-DD') AS date FROM food_log WHERE user_id = $1 ORDER BY 1", userId),

  /** Primer dato de la persona (entrenamiento, medida o comida), para el período "todo" */
  async firstDate(userId: string): Promise<string | null> {
    const { rows } = await db().query<{ date: string | null }>(
      `SELECT to_char(least(
                (SELECT min(date) FROM training_sessions WHERE owner_id = $1),
                (SELECT min(date) FROM body_measurements WHERE user_id = $1),
                (SELECT min(date) FROM food_log WHERE user_id = $1)), 'YYYY-MM-DD') AS date`,
      [userId],
    );
    return rows[0]?.date ?? null;
  },

  /** Días de la semana (1 = lunes) con rutina en el plan activo */
  async planDays(userId: string): Promise<number[]> {
    const { rows } = await db().query<{ weekday: number }>(
      `SELECT d.weekday FROM training_plan_days d JOIN training_plans p ON p.id = d.plan_id
        WHERE p.owner_id = $1 AND p.active ORDER BY 1`,
      [userId],
    );
    return rows.map((r) => r.weekday);
  },

  /**
   * Series hechas de fuerza con repeticiones hasta una fecha, en el orden en que se hicieron (para el volumen y los
   * récords). Con key solo las de ese ejercicio ("source:id").
   */
  async doneSets(userId: string, to: string, key: string | null = null): Promise<DoneSet[]> {
    // shortcut: trae todo el historial en cada consulta; si una persona llega a decenas de miles de series, guardar los récords al registrar
    const { rows } = await db().query<{ session_id: string; date: string; key: string; weight_kg: number | null; reps: number }>(
      `SELECT s.id AS session_id, to_char(s.date, 'YYYY-MM-DD') AS date, e.exercise_source || ':' || e.exercise_id AS key,
              t.weight_kg::float AS weight_kg, t.reps
         FROM training_sets t
         JOIN training_session_exercises e ON e.id = t.exercise_id
         JOIN training_sessions s ON s.id = e.session_id
        WHERE s.owner_id = $1 AND s.date <= $2 AND t.done AND t.reps > 0 AND e.kind = 'strength'
          AND ($3::text IS NULL OR e.exercise_source || ':' || e.exercise_id = $3)
        ORDER BY s.date, coalesce(s.started_at, s.created_at), s.id, e.position, t.position`,
      [userId, to, key],
    );
    return rows.map((r) => ({ sessionId: r.session_id, date: r.date, key: r.key, weightKg: r.weight_kg, reps: r.reps }));
  },

  /** Minutos de cardio hechos entre dos fechas */
  async cardioMinutes(userId: string, from: string, to: string): Promise<number> {
    const { rows } = await db().query<{ n: number }>(
      `SELECT coalesce(sum(t.minutes), 0)::float AS n
         FROM training_sets t
         JOIN training_session_exercises e ON e.id = t.exercise_id
         JOIN training_sessions s ON s.id = e.session_id
        WHERE s.owner_id = $1 AND s.date BETWEEN $2 AND $3 AND t.done AND e.kind = 'cardio'`,
      [userId, from, to],
    );
    return rows[0]!.n;
  },

  /** Agua de cada día con algo tomado */
  async water(userId: string, from: string, to: string): Promise<{ date: string; ml: number }[]> {
    const { rows } = await db().query<{ date: string; ml: number }>(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, water_ml AS ml FROM nutrition_days
        WHERE user_id = $1 AND date BETWEEN $2 AND $3 AND water_ml > 0 ORDER BY date`,
      [userId, from, to],
    );
    return rows;
  },
};
