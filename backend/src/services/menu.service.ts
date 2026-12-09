import { createHash, randomUUID } from 'node:crypto';
import { DEFAULT_MEALS, scaleNutrients, shoppingAmount, weekStart } from '../lib/foods.js';
import { HttpError, badRequest, notFound } from '../lib/http-error.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import { familiesRepository } from '../repositories/families.repository.js';
import { fitnessRepository } from '../repositories/fitness.repository.js';
import { listsRepository } from '../repositories/lists.repository.js';
import { menuRepository, type MenuItemRow, type MenuItemData } from '../repositories/menu.repository.js';
import { recipesRepository } from '../repositories/recipes.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { requireMember } from './families.service.js';
import { itemsService } from './items.service.js';
import { getAccess, listsService, requireEdit } from './lists.service.js';
import { nutritionService } from './nutrition.service.js';

export interface MenuItemInput {
  date: string;
  meal: MenuItemRow['meal'];
  recipeId: string | null;
  name: string | null;
  kcal: number | null;
}

/** Id fijo a partir de otros (copiar dos veces el mismo plato no lo duplica en el registro) */
export const stableId = (...parts: string[]) => {
  const h = createHash('md5').update(parts.join(':')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

async function todayOf(userId: string) {
  return todayIn((await usersRepository.findById(userId))?.timezone ?? 'UTC');
}

const eatersOf = (item: MenuItemRow, members: string[]) => members.filter((m) => !item.skips.includes(m));

async function memberIds(familyId: string) {
  return (await familiesRepository.listMembers(familyId)).map((m) => m.user_id);
}

/** Ingredientes de las recetas del periodo, ajustados a cuántos comen y sumados por alimento */
async function shoppingLines(familyId: string, userId: string, from: string, to: string) {
  const [items, members, profile, user] = await Promise.all([
    menuRepository.between(familyId, from, to),
    memberIds(familyId),
    fitnessRepository.findProfile(userId),
    usersRepository.findById(userId),
  ]);
  const units = profile?.units ?? (user?.locale === 'en' ? 'imperial' : 'metric');
  const sums = new Map<string, { name: string; basis: 'g' | 'ml'; amount: number }>();
  const noIngredients = new Set<string>();
  for (const item of items) {
    const eaters = eatersOf(item, members).length;
    if (!item.recipe || !eaters) continue;
    if (!item.recipe.ingredients.length) noIngredients.add(item.name);
    for (const ing of item.recipe.ingredients) {
      const line = sums.get(ing.ref) ?? { name: ing.name, basis: ing.basis, amount: 0 };
      line.amount += (ing.amount * eaters) / item.recipe.servings;
      sums.set(ing.ref, line);
    }
  }
  const lines = [...sums.entries()]
    .map(([key, l]) => ({ key, name: l.name, ...shoppingAmount(l.amount, l.basis, units) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { lines, noIngredients: [...noIngredients] };
}

export const menuService = {
  /** La semana (lunes a domingo) del grupo con quién come cada plato y las listas de compras donde puedo agregar */
  async week(familyId: string, userId: string, start: string | null) {
    const role = await requireMember(familyId, userId);
    const today = await todayOf(userId);
    const from = weekStart(start ?? today);
    const [items, members, lists] = await Promise.all([
      menuRepository.between(familyId, from, addDays(from, 6)),
      familiesRepository.listMembers(familyId),
      listsRepository.listForFamily(familyId, userId, false),
    ]);
    const ids = members.map((m) => m.user_id);
    return {
      start: from,
      today,
      meals: DEFAULT_MEALS,
      members: members.map((m) => ({ id: m.user_id, nickname: m.nickname, avatarUrl: m.avatar_url, avatarPreset: m.avatar_preset })),
      items: items.map((i) => ({
        id: i.id,
        date: i.date,
        meal: i.meal,
        name: i.name,
        recipeId: i.recipe_id,
        kcal: i.recipe ? i.recipe.kcal : i.kcal,
        servings: i.recipe?.servings ?? null,
        ingredients: i.recipe ? i.recipe.ingredients.length : 0,
        eaters: eatersOf(i, ids),
      })),
      // Listas de compras donde puedo agregar (mismo permiso que editar la lista: mía, o del grupo si soy líder)
      lists: lists
        .filter((l) => l.type === 'shopping' && (l.created_by === userId || (role === 'leader' && !l.is_private)))
        .map((l) => ({ id: l.id, name: l.name })),
    };
  },

  async saveItem(familyId: string, userId: string, id: string, input: MenuItemInput) {
    await requireMember(familyId, userId);
    let data: MenuItemData;
    if (input.recipeId) {
      const r = await recipesRepository.findVisible(userId, input.recipeId);
      if (!r) throw badRequest('VALIDATION', { fields: { recipeId: 'MENU_RECIPE_INVALID' } });
      data = {
        date: input.date,
        meal: input.meal,
        recipeId: r.id,
        name: (input.name ?? r.name).slice(0, 80),
        kcal: null,
        recipe: {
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
        },
      };
    } else {
      if (!input.name) throw badRequest('VALIDATION', { fields: { name: 'MENU_NAME_REQUIRED' } });
      data = { date: input.date, meal: input.meal, recipeId: null, recipe: null, name: input.name, kcal: input.kcal };
    }
    if (!(await menuRepository.save(familyId, userId, id, data))) throw new HttpError(409, 'MENU_ID_TAKEN');
    return this.week(familyId, userId, input.date);
  },

  async removeItem(familyId: string, userId: string, id: string) {
    await requireMember(familyId, userId);
    const item = await menuRepository.find(id);
    await menuRepository.remove(familyId, id);
    return this.week(familyId, userId, item?.date ?? null);
  },

  /** Cada persona marca si come ese plato */
  async setEats(familyId: string, userId: string, id: string, eats: boolean) {
    await requireMember(familyId, userId);
    const item = await menuRepository.find(id);
    if (!item || item.family_id !== familyId) throw notFound('MENU_ITEM_NOT_FOUND');
    await menuRepository.setEats(id, userId, eats);
    return this.week(familyId, userId, item.date);
  },

  /** Copia a mi registro los platos del día que como: receta = 1 porción; texto con kcal = "solo calorías" */
  async copyDay(familyId: string, userId: string, date: string) {
    await requireMember(familyId, userId);
    const items = (await menuRepository.between(familyId, date, date)).filter((i) => !i.skips.includes(userId));
    const { meals } = await nutritionService.settings(userId);
    let added = 0;
    let skipped = 0;
    for (const i of items) {
      if (!i.recipe && i.kcal === null) {
        skipped++;
        continue;
      }
      const values = i.recipe
        ? scaleNutrients(i.recipe, 100)
        : { kcal: i.kcal!, protein: 0, carbs: 0, fat: 0, fiber: null, sugar: null, sodium: null };
      await nutritionService.saveEntry(userId, {
        id: stableId(i.id, userId),
        date,
        meal: meals.some((m) => m.id === i.meal) ? i.meal : meals[0]!.id,
        kind: i.recipe && i.recipe_id ? 'recipe' : 'quick',
        ref: i.recipe && i.recipe_id ? `recipe:${i.recipe_id}` : null,
        name: i.name,
        amount: i.recipe ? 1 : null,
        unit: i.recipe ? 'serving' : null,
        label: null,
        ...values,
      });
      added++;
    }
    return { added, skipped };
  },

  async shopping(familyId: string, userId: string, from: string, to: string) {
    await requireMember(familyId, userId);
    return shoppingLines(familyId, userId, from, to);
  },

  /**
   * Pasa los ingredientes a una lista de Compras del grupo (existente o nueva). Si el artículo ya está pendiente con la
   * misma unidad, se suma la cantidad.
   */
  async toList(
    familyId: string,
    userId: string,
    input: { from: string; to: string; listId: string | null; listName: string | null; skip: string[] },
  ) {
    await requireMember(familyId, userId);
    const { lines } = await shoppingLines(familyId, userId, input.from, input.to);
    const chosen = lines.filter((l) => !input.skip.includes(l.key));
    if (!chosen.length) throw badRequest('MENU_SHOPPING_EMPTY');
    let listId = input.listId;
    if (listId) {
      const access = await getAccess(listId, userId);
      requireEdit(access);
      if (access.list.family_id !== familyId || access.list.type !== 'shopping') throw badRequest('MENU_LIST_INVALID');
    } else {
      if (!input.listName) throw badRequest('VALIDATION', { fields: { listName: 'MENU_LIST_NAME_REQUIRED' } });
      listId = randomUUID();
      await listsService.create(familyId, userId, {
        id: listId,
        name: input.listName,
        type: 'shopping',
        color: 'green',
        icon: 'cart',
        isPrivate: false,
      });
    }
    const { items } = await listsService.detail(listId, userId);
    let added = 0;
    let updated = 0;
    for (const line of chosen) {
      const same = items.find(
        (i) => !i.completedAt && !i.parentId && i.text.trim().toLowerCase() === line.name.toLowerCase() && i.unit === line.unit,
      );
      if (same) {
        const amount = Math.round((Number(same.amount ?? 0) + line.amount) * 100) / 100;
        await itemsService.update(listId, same.id, userId, { amount });
        updated++;
      } else {
        await itemsService.create(listId, userId, { text: line.name.slice(0, 200), amount: line.amount, unit: line.unit });
        added++;
      }
    }
    return { listId, added, updated };
  },
};
