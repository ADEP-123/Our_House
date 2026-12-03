import { db } from '../config/database.js';
import type { FoodPortion, Nutrients } from '../lib/foods.js';

export type FoodSource = 'manual' | 'usda' | 'off';

export interface FoodRow {
  id: string;
  owner_id: string;
  owner_nickname: string;
  name: string;
  brand: string | null;
  basis: 'g' | 'ml';
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodium: number | null;
  portions: FoodPortion[];
  source: FoodSource;
  source_ref: string | null;
  barcode: string | null;
  nutriscore: string | null;
  nova: number | null;
  shared: boolean;
}

export interface FoodData extends Nutrients {
  name: string;
  brand: string | null;
  basis: 'g' | 'ml';
  portions: FoodPortion[];
  source: FoodSource;
  sourceRef: string | null;
  barcode: string | null;
  nutriscore: string | null;
  nova: number | null;
  shared: boolean;
}

const SELECT = `SELECT f.*, u.nickname AS owner_nickname FROM foods f JOIN users u ON u.id = f.owner_id`;

/** Los míos y los compartidos por quienes comparten algún grupo conmigo hoy */
const VISIBLE = `(f.owner_id = $1 OR (f.shared AND EXISTS (
  SELECT 1 FROM family_members a JOIN family_members b ON b.family_id = a.family_id
   WHERE a.user_id = $1 AND b.user_id = f.owner_id)))`;

const COLUMNS = (d: FoodData) => [
  d.name,
  d.brand,
  d.basis,
  d.kcal,
  d.protein,
  d.carbs,
  d.fat,
  d.fiber,
  d.sugar,
  d.sodium,
  JSON.stringify(d.portions),
  d.barcode,
  d.nutriscore,
  d.nova,
  d.shared,
];

export const foodsRepository = {
  async visible(userId: string): Promise<FoodRow[]> {
    const { rows } = await db().query<FoodRow>(`${SELECT} WHERE ${VISIBLE} ORDER BY f.owner_id = $1 DESC, lower(f.name)`, [userId]);
    return rows;
  },

  async findVisible(userId: string, id: string): Promise<FoodRow | null> {
    const { rows } = await db().query<FoodRow>(`${SELECT} WHERE f.id = $2 AND ${VISIBLE}`, [userId, id]);
    return rows[0] ?? null;
  },

  /** El que ya guardé de USDA u Open Food Facts */
  async findBySource(userId: string, source: FoodSource, ref: string): Promise<string | null> {
    const { rows } = await db().query<{ id: string }>('SELECT id FROM foods WHERE owner_id = $1 AND source = $2 AND source_ref = $3', [
      userId,
      source,
      ref,
    ]);
    return rows[0]?.id ?? null;
  },

  /** false si el id ya existe (de otra persona) o el origen ya está guardado */
  async create(userId: string, id: string, d: FoodData): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO foods (id, owner_id, source, source_ref, name, brand, basis, kcal, protein, carbs, fat, fiber, sugar, sodium, portions,
                          barcode, nutriscore, nova, shared)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19) ON CONFLICT DO NOTHING`,
      [id, userId, d.source, d.sourceRef, ...COLUMNS(d)],
    );
    return rowCount === 1;
  },

  /** El origen no cambia al editar */
  async update(id: string, d: FoodData): Promise<void> {
    await db().query(
      `UPDATE foods SET name = $2, brand = $3, basis = $4, kcal = $5, protein = $6, carbs = $7, fat = $8, fiber = $9, sugar = $10,
              sodium = $11, portions = $12, barcode = $13, nutriscore = $14, nova = $15, shared = $16, updated_at = now()
        WHERE id = $1`,
      [id, ...COLUMNS(d)],
    );
  },

  async remove(id: string): Promise<void> {
    await db().query('DELETE FROM foods WHERE id = $1', [id]);
    await db().query('DELETE FROM food_favorites WHERE ref = $1', [`food:${id}`]);
  },

  async favorites(userId: string): Promise<string[]> {
    const { rows } = await db().query<{ ref: string }>('SELECT ref FROM food_favorites WHERE user_id = $1 ORDER BY created_at', [userId]);
    return rows.map((r) => r.ref);
  },

  /** Los últimos 20 alimentos usados */
  async recent(userId: string): Promise<string[]> {
    const { rows } = await db().query<{ ref: string }>('SELECT ref FROM food_recent WHERE user_id = $1 ORDER BY used_at DESC LIMIT 20', [
      userId,
    ]);
    return rows.map((r) => r.ref);
  },

  async touchRecent(userId: string, refs: string[]): Promise<void> {
    if (!refs.length) return;
    await db().query(
      `INSERT INTO food_recent (user_id, ref) SELECT $1, unnest($2::text[])
       ON CONFLICT (user_id, ref) DO UPDATE SET used_at = now()`,
      [userId, refs],
    );
  },

  async setFavorite(userId: string, ref: string, on: boolean): Promise<void> {
    await db().query(
      on
        ? 'INSERT INTO food_favorites (user_id, ref) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM food_favorites WHERE user_id = $1 AND ref = $2',
      [userId, ref],
    );
  },
};
