import { randomUUID } from 'node:crypto';
import { recipePerServing, type Nutrients, type RecipeIngredient } from '../lib/foods.js';
import { GENERIC_FOODS } from '../lib/generic-foods.js';
import { HttpError, badRequest, forbidden, notFound } from '../lib/http-error.js';
import { foodsRepository } from '../repositories/foods.repository.js';
import { recipesRepository, type RecipeData, type RecipeRow } from '../repositories/recipes.repository.js';
import { usersRepository } from '../repositories/users.repository.js';

/** Lo que manda el cliente: en modo ingredientes solo la referencia, la cantidad y cómo la eligió */
export type RecipeInput = Omit<RecipeData, 'ingredients' | keyof Nutrients> & {
  [K in keyof Nutrients]: Nutrients[K] | null;
} & { id?: string; ingredients: { ref: string; amount: number; label: string | null }[] };

const GENERIC = new Map(GENERIC_FOODS.map((g) => [g.id, g]));

const toView = (r: RecipeRow, userId: string) => ({
  id: r.id,
  name: r.name,
  mode: r.mode,
  servings: r.servings,
  cookedG: r.cooked_g,
  kcal: r.kcal,
  protein: r.protein,
  carbs: r.carbs,
  fat: r.fat,
  fiber: r.fiber,
  sugar: r.sugar,
  sodium: r.sodium,
  ingredients: r.ingredients,
  tags: r.tags,
  instructions: r.instructions,
  shared: r.shared,
  owner: { id: r.owner_id, nickname: r.owner_nickname },
  mine: r.owner_id === userId,
});

async function mine(userId: string, id: string) {
  const row = await recipesRepository.findVisible(userId, id);
  if (!row) throw notFound('RECIPE_NOT_FOUND');
  if (row.owner_id !== userId) throw forbidden('RECIPE_OWNER_ONLY');
  return row;
}

/**
 * Datos a guardar: en modo ingredientes, copia los valores actuales de cada alimento (genérico o uno que veo) y
 * calcula los de la porción. Un alimento que ya no veo conserva la copia que tenía la receta.
 */
async function resolve(userId: string, input: RecipeInput, previous: RecipeIngredient[] = []): Promise<RecipeData> {
  const { id: _id, ingredients, ...rest } = input;
  if (input.mode === 'totals') {
    const missing = (['kcal', 'protein', 'carbs', 'fat'] as const).filter((k) => input[k] === null);
    if (missing.length) throw badRequest('VALIDATION', { fields: Object.fromEntries(missing.map((k) => [k, 'RECIPE_VALUE_REQUIRED'])) });
    return { ...rest, kcal: input.kcal!, protein: input.protein!, carbs: input.carbs!, fat: input.fat!, ingredients: [] };
  }
  if (!ingredients.length) throw badRequest('VALIDATION', { fields: { ingredients: 'RECIPE_INGREDIENTS_REQUIRED' } });
  const foods = new Map((await foodsRepository.visible(userId)).map((f) => [`food:${f.id}`, f]));
  const locale = (await usersRepository.findById(userId))?.locale === 'en' ? 'en' : 'es';
  const kept = new Map(previous.map((i) => [i.ref, i]));
  const fields: Record<string, string> = {};
  const resolved = ingredients.map((i, n): RecipeIngredient | null => {
    const [kind, ref = ''] = i.ref.split(':');
    const g = kind === 'generic' ? GENERIC.get(ref) : undefined;
    const f = foods.get(i.ref);
    const base = g ? { ...g, name: g.name[locale], basis: 'g' as const } : f ? { ...f, basis: f.basis } : kept.get(i.ref);
    if (!base) {
      fields[`ingredients.${n}.ref`] = 'RECIPE_INGREDIENT_INVALID';
      return null;
    }
    // Los genéricos guardan el nombre en el idioma de quien guarda la receta
    return {
      ref: i.ref,
      name: base.name,
      basis: base.basis,
      amount: i.amount,
      label: i.label,
      kcal: base.kcal,
      protein: base.protein,
      carbs: base.carbs,
      fat: base.fat,
      fiber: base.fiber,
      sugar: base.sugar,
      sodium: base.sodium,
    };
  });
  if (Object.keys(fields).length) throw badRequest('VALIDATION', { fields });
  const list = resolved as RecipeIngredient[];
  return { ...rest, ...recipePerServing(list, input.servings), ingredients: list };
}

export const recipesService = {
  /** Mis recetas y las compartidas de mis grupos */
  async list(userId: string) {
    return (await recipesRepository.visible(userId)).map((r) => toView(r, userId));
  },

  async get(userId: string, id: string) {
    const row = await recipesRepository.findVisible(userId, id);
    if (!row) throw notFound('RECIPE_NOT_FOUND');
    return toView(row, userId);
  },

  /** Reenviar la misma creación devuelve la que ya existe */
  async create(userId: string, input: RecipeInput) {
    const id = input.id ?? randomUUID();
    const existing = await recipesRepository.findVisible(userId, id);
    if (existing?.owner_id === userId) return toView(existing, userId);
    const data = await resolve(userId, input);
    if (!(await recipesRepository.create(userId, id, data))) throw new HttpError(409, 'RECIPE_ID_TAKEN');
    await foodsRepository.touchRecent(
      userId,
      data.ingredients.map((i) => i.ref),
    );
    return this.get(userId, id);
  },

  async update(userId: string, id: string, input: RecipeInput) {
    const row = await mine(userId, id);
    const data = await resolve(userId, input, row.ingredients);
    await recipesRepository.update(id, data);
    await foodsRepository.touchRecent(
      userId,
      data.ingredients.map((i) => i.ref),
    );
    return this.get(userId, id);
  },

  async remove(userId: string, id: string) {
    await mine(userId, id);
    await recipesRepository.remove(id);
  },

  /** Copia propia de una receta que veo: "Nombre (de Ana)", sin compartir, con la misma copia de los valores */
  async copy(userId: string, id: string) {
    const row = await recipesRepository.findVisible(userId, id);
    if (!row) throw notFound('RECIPE_NOT_FOUND');
    const locale = (await usersRepository.findById(userId))?.locale === 'en' ? 'en' : 'es';
    const suffix = ` (${locale === 'en' ? 'from' : 'de'} ${row.owner_nickname})`;
    const newId = randomUUID();
    await recipesRepository.create(userId, newId, {
      name: row.name.slice(0, 80 - suffix.length) + suffix,
      mode: row.mode,
      servings: row.servings,
      cookedG: row.cooked_g,
      kcal: row.kcal,
      protein: row.protein,
      carbs: row.carbs,
      fat: row.fat,
      fiber: row.fiber,
      sugar: row.sugar,
      sodium: row.sodium,
      ingredients: row.ingredients,
      tags: row.tags,
      instructions: row.instructions,
      shared: false,
    });
    return this.get(userId, newId);
  },
};
