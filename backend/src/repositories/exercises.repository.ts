import { db } from '../config/database.js';

export interface CustomExerciseRow {
  id: string;
  owner_id: string;
  owner_nickname: string;
  name: string;
  primary_muscles: string[];
  secondary_muscles: string[];
  equipment: string[];
  instructions: string | null;
  figure_id: string | null;
  shared: boolean;
  updated_at: Date;
}

export interface CustomExerciseData {
  name: string;
  primary: string[];
  secondary: string[];
  equipment: string[];
  instructions: string | null;
  figureId: string | null;
  shared: boolean;
}

const SELECT = `SELECT e.*, u.nickname AS owner_nickname FROM custom_exercises e JOIN users u ON u.id = e.owner_id`;

/** Los míos y los compartidos por quienes comparten algún grupo conmigo hoy */
const VISIBLE = `(e.owner_id = $1 OR (e.shared AND EXISTS (
  SELECT 1 FROM family_members a JOIN family_members b ON b.family_id = a.family_id
   WHERE a.user_id = $1 AND b.user_id = e.owner_id)))`;

export const exercisesRepository = {
  async visible(userId: string): Promise<CustomExerciseRow[]> {
    const { rows } = await db().query<CustomExerciseRow>(`${SELECT} WHERE ${VISIBLE} ORDER BY e.owner_id = $1 DESC, lower(e.name)`, [userId]);
    return rows;
  },

  async findVisible(userId: string, id: string): Promise<CustomExerciseRow | null> {
    const { rows } = await db().query<CustomExerciseRow>(`${SELECT} WHERE e.id = $2 AND ${VISIBLE}`, [userId, id]);
    return rows[0] ?? null;
  },

  /** null si el nombre ya existe para esa persona (o el id ya está usado por otra) */
  async create(userId: string, id: string, d: CustomExerciseData): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO custom_exercises (id, owner_id, name, primary_muscles, secondary_muscles, equipment, instructions, figure_id, shared)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
      [id, userId, d.name, d.primary, d.secondary, d.equipment, d.instructions, d.figureId, d.shared],
    );
    return rowCount === 1;
  },

  async update(id: string, d: CustomExerciseData): Promise<void> {
    await db().query(
      `UPDATE custom_exercises SET name = $2, primary_muscles = $3, secondary_muscles = $4, equipment = $5, instructions = $6,
              figure_id = $7, shared = $8, updated_at = now()
        WHERE id = $1`,
      [id, d.name, d.primary, d.secondary, d.equipment, d.instructions, d.figureId, d.shared],
    );
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM custom_exercises WHERE id = $1', [id]);
  },

  async nameTaken(userId: string, name: string, exceptId: string | null): Promise<boolean> {
    const { rowCount } = await db().query(
      'SELECT 1 FROM custom_exercises WHERE owner_id = $1 AND lower(name) = lower($2) AND id IS DISTINCT FROM $3',
      [userId, name, exceptId],
    );
    return (rowCount ?? 0) > 0;
  },
};
