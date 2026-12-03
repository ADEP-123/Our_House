import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { GENERIC_FOODS } from '../lib/generic-foods.js';
import { HttpError, badRequest, forbidden, notFound } from '../lib/http-error.js';
import { searchUsda } from '../lib/usda.js';
import { foodsRepository, type FoodData, type FoodRow } from '../repositories/foods.repository.js';

export type FoodInput = FoodData & { id?: string };

const GENERIC_IDS = new Set(GENERIC_FOODS.map((f) => f.id));

const toView = (r: FoodRow, userId: string) => ({
  id: r.id,
  name: r.name,
  brand: r.brand,
  basis: r.basis,
  kcal: r.kcal,
  protein: r.protein,
  carbs: r.carbs,
  fat: r.fat,
  fiber: r.fiber,
  sugar: r.sugar,
  sodium: r.sodium,
  portions: r.portions,
  source: r.source,
  sourceRef: r.source_ref,
  barcode: r.barcode,
  nutriscore: r.nutriscore,
  nova: r.nova,
  shared: r.shared,
  owner: { id: r.owner_id, nickname: r.owner_nickname },
  mine: r.owner_id === userId,
});

async function mine(userId: string, id: string) {
  const row = await foodsRepository.findVisible(userId, id);
  if (!row) throw notFound('FOOD_NOT_FOUND');
  if (row.owner_id !== userId) throw forbidden('FOOD_OWNER_ONLY');
  return row;
}

export const foodsService = {
  /** Mis alimentos y los compartidos de mis grupos, mis favoritos, los recientes y si se puede buscar en USDA */
  async list(userId: string) {
    const [rows, favorites, recent] = await Promise.all([
      foodsRepository.visible(userId),
      foodsRepository.favorites(userId),
      foodsRepository.recent(userId),
    ]);
    return { foods: rows.map((r) => toView(r, userId)), favorites, recent, usda: !!env.fdcApiKey };
  },

  async get(userId: string, id: string) {
    const row = await foodsRepository.findVisible(userId, id);
    if (!row) throw notFound('FOOD_NOT_FOUND');
    return toView(row, userId);
  },

  /** Reenviar la misma creación, o elegir otra vez el mismo de USDA u Open Food Facts, devuelve el que ya existe */
  async create(userId: string, input: FoodInput) {
    const { id = randomUUID(), ...data } = input;
    if (data.source === 'manual') data.sourceRef = null;
    else if (!data.sourceRef) throw badRequest('VALIDATION', { fields: { sourceRef: 'FOOD_SOURCE_REF_REQUIRED' } });
    const existing = await foodsRepository.findVisible(userId, id);
    if (existing?.owner_id === userId) return toView(existing, userId);
    if (data.sourceRef) {
      const same = await foodsRepository.findBySource(userId, data.source, data.sourceRef);
      if (same) return this.get(userId, same);
    }
    if (!(await foodsRepository.create(userId, id, data))) throw new HttpError(409, 'FOOD_ID_TAKEN');
    return this.get(userId, id);
  },

  async update(userId: string, id: string, data: FoodData) {
    await mine(userId, id);
    await foodsRepository.update(id, data);
    return this.get(userId, id);
  },

  async remove(userId: string, id: string) {
    await mine(userId, id);
    await foodsRepository.remove(id);
  },

  /** ref: 'generic:<ndb>' o 'food:<id>' de un alimento que veo */
  async favorite(userId: string, ref: string, on: boolean) {
    const [kind, id = ''] = ref.split(':');
    const ok = kind === 'generic' ? GENERIC_IDS.has(id) : kind === 'food' && !!(await foodsRepository.findVisible(userId, id));
    if (on && !ok) throw notFound('FOOD_NOT_FOUND');
    await foodsRepository.setFavorite(userId, ref, on);
    return foodsRepository.favorites(userId);
  },

  async usda(query: string) {
    let results;
    try {
      results = await searchUsda(query);
    } catch {
      throw new HttpError(502, 'FOOD_USDA_FAILED');
    }
    if (!results) throw new HttpError(503, 'FOOD_USDA_UNAVAILABLE');
    return results;
  },
};
