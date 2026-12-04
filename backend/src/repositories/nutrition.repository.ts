import { db } from '../config/database.js';
import type { Nutrients } from '../lib/foods.js';

export interface MealDef {
  id: string;
  name: string;
}

export interface NutritionSettingsRow {
  meals: MealDef[] | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  water_ml: number | null;
  glass_ml: number;
  bottle_ml: number;
}

export interface LogEntry extends Nutrients {
  id: string;
  date: string;
  meal: string;
  kind: 'food' | 'recipe' | 'quick';
  ref: string | null;
  name: string;
  amount: number | null;
  unit: 'g' | 'ml' | 'serving' | null;
  label: string | null;
}

export interface SavedMealItem extends Nutrients {
  kind: LogEntry['kind'];
  ref: string | null;
  name: string;
  amount: number | null;
  unit: LogEntry['unit'];
  label: string | null;
}

const ENTRY = `id, to_char(date, 'YYYY-MM-DD') AS date, meal, kind, ref, name, amount, unit, label,
  kcal, protein, carbs, fat, fiber, sugar, sodium`;

/** Lo que quien cocinó comparte: la receta con sus valores por porción */
export interface SharedRecipe extends Nutrients {
  ref: string;
  name: string;
  servings: number;
  cookedG: number | null;
}

export interface MealShareRow {
  id: string;
  from_user: string;
  from_nickname: string;
  to_user: string;
  date: string;
  meal: string;
  recipe: SharedRecipe;
  answered: boolean;
}

const SHARE = `SELECT s.id, s.from_user, u.nickname AS from_nickname, s.to_user, to_char(s.date, 'YYYY-MM-DD') AS date, s.meal,
  s.recipe, s.answered FROM meal_shares s JOIN users u ON u.id = s.from_user`;

export const nutritionRepository = {
  /** Las personas con las que comparto algún grupo hoy */
  async companions(userId: string): Promise<{ id: string; nickname: string }[]> {
    const { rows } = await db().query<{ id: string; nickname: string }>(
      `SELECT DISTINCT u.id, u.nickname FROM family_members a
         JOIN family_members b ON b.family_id = a.family_id AND b.user_id <> a.user_id
         JOIN users u ON u.id = b.user_id
        WHERE a.user_id = $1 ORDER BY u.nickname`,
      [userId],
    );
    return rows;
  },

  async pendingShares(userId: string, date: string): Promise<MealShareRow[]> {
    const { rows } = await db().query<MealShareRow>(
      `${SHARE} WHERE s.to_user = $1 AND s.date = $2 AND NOT s.answered ORDER BY s.created_at`,
      [userId, date],
    );
    return rows;
  },

  /** Los avisos nuevos (uno que ya existía no se repite) */
  async createShares(
    fromUser: string,
    toUsers: string[],
    date: string,
    meal: string,
    recipe: SharedRecipe,
  ): Promise<{ id: string; to_user: string; date: string }[]> {
    const { rows } = await db().query<{ id: string; to_user: string; date: string }>(
      `INSERT INTO meal_shares (from_user, to_user, date, meal, recipe) SELECT $1, unnest($2::uuid[]), $3, $4, $5
       ON CONFLICT DO NOTHING RETURNING id, to_user, to_char(date, 'YYYY-MM-DD') AS date`,
      [fromUser, toUsers, date, meal, JSON.stringify(recipe)],
    );
    return rows;
  },

  async findShare(id: string): Promise<MealShareRow | null> {
    const { rows } = await db().query<MealShareRow>(`${SHARE} WHERE s.id = $1`, [id]);
    return rows[0] ?? null;
  },

  async answerShare(id: string): Promise<void> {
    await db().query('UPDATE meal_shares SET answered = true WHERE id = $1', [id]);
  },

  async settings(userId: string): Promise<NutritionSettingsRow | null> {
    const { rows } = await db().query<NutritionSettingsRow>('SELECT * FROM nutrition_settings WHERE user_id = $1', [userId]);
    return rows[0] ?? null;
  },

  async saveSettings(userId: string, s: NutritionSettingsRow): Promise<void> {
    await db().query(
      `INSERT INTO nutrition_settings (user_id, meals, protein_g, carbs_g, fat_g, water_ml, glass_ml, bottle_ml)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id) DO UPDATE SET meals = EXCLUDED.meals, protein_g = EXCLUDED.protein_g, carbs_g = EXCLUDED.carbs_g,
         fat_g = EXCLUDED.fat_g, water_ml = EXCLUDED.water_ml, glass_ml = EXCLUDED.glass_ml, bottle_ml = EXCLUDED.bottle_ml,
         updated_at = now()`,
      [userId, s.meals ? JSON.stringify(s.meals) : null, s.protein_g, s.carbs_g, s.fat_g, s.water_ml, s.glass_ml, s.bottle_ml],
    );
  },

  async entries(userId: string, date: string): Promise<LogEntry[]> {
    const { rows } = await db().query<LogEntry>(`SELECT ${ENTRY} FROM food_log WHERE user_id = $1 AND date = $2 ORDER BY created_at`, [
      userId,
      date,
    ]);
    return rows;
  },

  /** Dueño de una entrada (para no pisar la de otra persona con el mismo id) */
  async entryOwner(id: string): Promise<string | null> {
    const { rows } = await db().query<{ user_id: string }>('SELECT user_id FROM food_log WHERE id = $1', [id]);
    return rows[0]?.user_id ?? null;
  },

  async saveEntry(userId: string, e: LogEntry): Promise<void> {
    await db().query(
      `INSERT INTO food_log (id, user_id, date, meal, kind, ref, name, amount, unit, label, kcal, protein, carbs, fat, fiber, sugar, sodium)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, meal = EXCLUDED.meal, kind = EXCLUDED.kind, ref = EXCLUDED.ref,
         name = EXCLUDED.name, amount = EXCLUDED.amount, unit = EXCLUDED.unit, label = EXCLUDED.label, kcal = EXCLUDED.kcal,
         protein = EXCLUDED.protein, carbs = EXCLUDED.carbs, fat = EXCLUDED.fat, fiber = EXCLUDED.fiber, sugar = EXCLUDED.sugar,
         sodium = EXCLUDED.sodium, updated_at = now()`,
      [
        e.id,
        userId,
        e.date,
        e.meal,
        e.kind,
        e.ref,
        e.name,
        e.amount,
        e.unit,
        e.label,
        e.kcal,
        e.protein,
        e.carbs,
        e.fat,
        e.fiber,
        e.sugar,
        e.sodium,
      ],
    );
  },

  async removeEntry(userId: string, id: string): Promise<void> {
    await db().query('DELETE FROM food_log WHERE id = $1 AND user_id = $2', [id, userId]);
  },

  async day(userId: string, date: string): Promise<{ water_ml: number; closed: boolean }> {
    const { rows } = await db().query<{ water_ml: number; closed: boolean }>(
      'SELECT water_ml, closed FROM nutrition_days WHERE user_id = $1 AND date = $2',
      [userId, date],
    );
    return rows[0] ?? { water_ml: 0, closed: false };
  },

  async saveDay(userId: string, date: string, d: { waterMl?: number; closed?: boolean }): Promise<void> {
    await db().query(
      `INSERT INTO nutrition_days (user_id, date, water_ml, closed) VALUES ($1, $2, coalesce($3, 0), coalesce($4, false))
       ON CONFLICT (user_id, date) DO UPDATE SET water_ml = coalesce($3, nutrition_days.water_ml),
         closed = coalesce($4, nutrition_days.closed)`,
      [userId, date, d.waterMl ?? null, d.closed ?? null],
    );
  },

  /** Kcal del entrenamiento de ese día (sesiones guardadas) */
  async trainingKcal(userId: string, date: string): Promise<number> {
    const { rows } = await db().query<{ kcal: number | null }>(
      'SELECT sum(kcal)::float AS kcal FROM training_sessions WHERE owner_id = $1 AND date = $2',
      [userId, date],
    );
    return Math.round(rows[0]?.kcal ?? 0);
  },

  /** Totales por día con algo anotado, entre dos fechas */
  async totals(userId: string, from: string, to: string): Promise<(Nutrients & { date: string })[]> {
    const { rows } = await db().query<Nutrients & { date: string }>(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, sum(kcal)::float AS kcal, sum(protein)::float AS protein,
              sum(carbs)::float AS carbs, sum(fat)::float AS fat, sum(fiber)::float AS fiber, sum(sugar)::float AS sugar,
              sum(sodium)::float AS sodium
         FROM food_log WHERE user_id = $1 AND date BETWEEN $2 AND $3 GROUP BY date ORDER BY date`,
      [userId, from, to],
    );
    return rows;
  },

  async savedMeals(userId: string): Promise<{ id: string; name: string; items: SavedMealItem[] }[]> {
    const { rows } = await db().query<{ id: string; name: string; items: SavedMealItem[] }>(
      'SELECT id, name, items FROM saved_meals WHERE user_id = $1 ORDER BY lower(name)',
      [userId],
    );
    return rows;
  },

  /** false si el id es de otra persona */
  async saveSavedMeal(userId: string, id: string, name: string, items: SavedMealItem[]): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO saved_meals (id, user_id, name, items) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, items = EXCLUDED.items WHERE saved_meals.user_id = $2`,
      [id, userId, name, JSON.stringify(items)],
    );
    return rowCount === 1;
  },

  async removeSavedMeal(userId: string, id: string): Promise<void> {
    await db().query('DELETE FROM saved_meals WHERE id = $1 AND user_id = $2', [id, userId]);
  },
};
