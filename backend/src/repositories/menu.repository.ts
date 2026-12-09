import { db } from '../config/database.js';
import type { Nutrients, RecipeIngredient } from '../lib/foods.js';

/** Copia de la receta en el plato: valores por porción, porciones, peso cocinado e ingredientes */
export interface MenuRecipe extends Nutrients {
  servings: number;
  cookedG: number | null;
  ingredients: RecipeIngredient[];
}

export interface MenuItemRow {
  id: string;
  family_id: string;
  date: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  recipe_id: string | null;
  recipe: MenuRecipe | null;
  name: string;
  kcal: number | null;
  /** Quienes marcaron que no comen */
  skips: string[];
}

export interface MenuItemData {
  date: string;
  meal: MenuItemRow['meal'];
  recipeId: string | null;
  recipe: MenuRecipe | null;
  name: string;
  kcal: number | null;
}

const SELECT = `SELECT i.id, i.family_id, to_char(i.date, 'YYYY-MM-DD') AS date, i.meal, i.recipe_id, i.recipe, i.name, i.kcal,
  coalesce((SELECT array_agg(s.user_id) FROM menu_skips s WHERE s.item_id = i.id), '{}') AS skips
  FROM menu_items i`;

export const menuRepository = {
  async between(familyId: string, from: string, to: string): Promise<MenuItemRow[]> {
    const { rows } = await db().query<MenuItemRow>(
      `${SELECT} WHERE i.family_id = $1 AND i.date BETWEEN $2 AND $3 ORDER BY i.date, i.created_at`,
      [familyId, from, to],
    );
    return rows;
  },

  async find(id: string): Promise<MenuItemRow | null> {
    const { rows } = await db().query<MenuItemRow>(`${SELECT} WHERE i.id = $1`, [id]);
    return rows[0] ?? null;
  },

  /** false si el id ya es de un plato de otro grupo */
  async save(familyId: string, userId: string, id: string, d: MenuItemData): Promise<boolean> {
    const { rowCount } = await db().query(
      `INSERT INTO menu_items (id, family_id, date, meal, recipe_id, recipe, name, kcal, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, meal = EXCLUDED.meal, recipe_id = EXCLUDED.recipe_id,
         recipe = EXCLUDED.recipe, name = EXCLUDED.name, kcal = EXCLUDED.kcal
       WHERE menu_items.family_id = $2`,
      [id, familyId, d.date, d.meal, d.recipeId, d.recipe ? JSON.stringify(d.recipe) : null, d.name, d.kcal, userId],
    );
    return rowCount === 1;
  },

  async remove(familyId: string, id: string): Promise<void> {
    await db().query('DELETE FROM menu_items WHERE id = $1 AND family_id = $2', [id, familyId]);
  },

  async setEats(itemId: string, userId: string, eats: boolean): Promise<void> {
    await db().query(
      eats
        ? 'DELETE FROM menu_skips WHERE item_id = $1 AND user_id = $2'
        : 'INSERT INTO menu_skips (item_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [itemId, userId],
    );
  },
};
