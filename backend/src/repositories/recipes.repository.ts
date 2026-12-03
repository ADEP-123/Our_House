import { db } from '../config/database.js';
import type { Nutrients, RecipeIngredient, RecipeTag } from '../lib/foods.js';

export interface RecipeRow extends Nutrients {
  id: string;
  owner_id: string;
  owner_nickname: string;
  name: string;
  mode: 'totals' | 'ingredients';
  servings: number;
  cooked_g: number | null;
  ingredients: RecipeIngredient[];
  tags: RecipeTag[];
  instructions: string | null;
  shared: boolean;
}

export interface RecipeData extends Nutrients {
  name: string;
  mode: 'totals' | 'ingredients';
  servings: number;
  cookedG: number | null;
  ingredients: RecipeIngredient[];
  tags: RecipeTag[];
  instructions: string | null;
  shared: boolean;
}

const SELECT = `SELECT r.*, u.nickname AS owner_nickname FROM recipes r JOIN users u ON u.id = r.owner_id`;

/** Las mías y las compartidas por quienes comparten algún grupo conmigo hoy */
const VISIBLE = `(r.owner_id = $1 OR (r.shared AND EXISTS (
  SELECT 1 FROM family_members a JOIN family_members b ON b.family_id = a.family_id
   WHERE a.user_id = $1 AND b.user_id = r.owner_id)))`;

const VALUES = (d: RecipeData) => [
  d.name,
  d.mode,
  d.servings,
  d.cookedG,
  d.kcal,
  d.protein,
  d.carbs,
  d.fat,
  d.fiber,
  d.sugar,
  d.sodium,
  JSON.stringify(d.ingredients),
  d.tags,
  d.instructions,
  d.shared,
];

export const recipesRepository = {
  async visible(userId: string): Promise<RecipeRow[]> {
    const { rows } = await db().query<RecipeRow>(`${SELECT} WHERE ${VISIBLE} ORDER BY r.owner_id = $1 DESC, lower(r.name)`, [userId]);
    return rows;
  },

  async findVisible(userId: string, id: string): Promise<RecipeRow | null> {
    const { rows } = await db().query<RecipeRow>(`${SELECT} WHERE r.id = $2 AND ${VISIBLE}`, [userId, id]);
    return rows[0] ?? null;
  },

  /** false si el id ya existe */
  async create(userId: string, id: string, d: RecipeData): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO recipes (id, owner_id, name, mode, servings, cooked_g, kcal, protein, carbs, fat, fiber, sugar, sodium, ingredients, tags,
                            instructions, shared)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) ON CONFLICT DO NOTHING`,
      [id, userId, ...VALUES(d)],
    );
    return rowCount === 1;
  },

  async update(id: string, d: RecipeData): Promise<void> {
    await db().query(
      `UPDATE recipes SET name = $2, mode = $3, servings = $4, cooked_g = $5, kcal = $6, protein = $7, carbs = $8, fat = $9, fiber = $10,
              sugar = $11, sodium = $12, ingredients = $13, tags = $14, instructions = $15, shared = $16, updated_at = now()
        WHERE id = $1`,
      [id, ...VALUES(d)],
    );
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM recipes WHERE id = $1', [id]);
  },
};
