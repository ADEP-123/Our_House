import { DEFAULT_MEALS, kcalOfMacros, sumNutrients, waterGoal } from '../lib/foods.js';
import { HttpError, badRequest } from '../lib/http-error.js';
import { addDays } from '../lib/recurrence.js';
import { foodsRepository } from '../repositories/foods.repository.js';
import { nutritionRepository, type LogEntry, type MealDef, type SavedMealItem } from '../repositories/nutrition.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { fitnessService } from './fitness.service.js';

const MEAL_NAMES = {
  es: { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', snack: 'Merienda' },
  en: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' },
};

export interface SettingsInput {
  meals: MealDef[] | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  waterMl: number | null;
  glassMl: number;
  bottleMl: number;
}

async function context(userId: string) {
  const [base, settings, user] = await Promise.all([
    fitnessService.nutritionBase(userId),
    nutritionRepository.settings(userId),
    usersRepository.findById(userId),
  ]);
  const locale = user?.locale === 'en' ? 'en' : 'es';
  const meals = settings?.meals ?? DEFAULT_MEALS.map((id) => ({ id, name: MEAL_NAMES[locale][id] }));
  const own = settings && settings.protein_g !== null && settings.carbs_g !== null && settings.fat_g !== null;
  // Supervisados (modo hábitos): sin metas de calorías ni de macros
  const target = base.habits
    ? null
    : own
      ? {
          kcal: kcalOfMacros(settings.protein_g!, settings.carbs_g!, settings.fat_g!),
          protein: settings.protein_g!,
          carbs: settings.carbs_g!,
          fat: settings.fat_g!,
        }
      : base.target;
  return { base, settings, meals, target, own: !!own, recommended: base.target };
}

function checkDate(date: string, today: string) {
  if (date > addDays(today, 1)) throw badRequest('VALIDATION', { fields: { date: 'NUTRITION_DATE_FUTURE' } });
}

export const nutritionService = {
  /** El día: metas (más el entrenamiento si la persona lo pidió), lo anotado por comida, agua y si lo cerró */
  async day(userId: string, date: string) {
    const { base, settings, meals, target } = await context(userId);
    const [entries, day, trainingKcal] = await Promise.all([
      nutritionRepository.entries(userId, date),
      nutritionRepository.day(userId, date),
      base.addTrainingKcal && target ? nutritionRepository.trainingKcal(userId, date) : Promise.resolve(0),
    ]);
    return {
      date,
      today: base.today,
      habits: base.habits,
      meals,
      target: target ? { ...target, trainingKcal } : null,
      water: {
        goal: settings?.water_ml ?? waterGoal(base.weightKg),
        ml: day.water_ml,
        glass: settings?.glass_ml ?? 250,
        bottle: settings?.bottle_ml ?? 500,
      },
      entries,
      totals: sumNutrients(entries),
      closed: day.closed,
    };
  },

  /** Promedio por día (solo días con algo anotado) de los últimos 7 o 30 días, contra la meta de hoy */
  async summary(userId: string, range: 'week' | 'month') {
    const { base, target } = await context(userId);
    const to = base.today;
    const from = addDays(to, range === 'week' ? -6 : -29);
    const days = await nutritionRepository.totals(userId, from, to);
    const avg = days.length
      ? sumNutrients(
          days.map((d) => ({
            kcal: d.kcal / days.length,
            protein: d.protein / days.length,
            carbs: d.carbs / days.length,
            fat: d.fat / days.length,
            fiber: d.fiber === null ? null : d.fiber / days.length,
            sugar: d.sugar === null ? null : d.sugar / days.length,
            sodium: d.sodium === null ? null : d.sodium / days.length,
          })),
        )
      : null;
    return { from, to, days: days.length, average: avg, target };
  },

  async saveEntry(userId: string, entry: LogEntry) {
    const { base } = await context(userId);
    checkDate(entry.date, base.today);
    const owner = await nutritionRepository.entryOwner(entry.id);
    if (owner && owner !== userId) throw new HttpError(409, 'NUTRITION_ID_TAKEN');
    await nutritionRepository.saveEntry(userId, entry);
    if (entry.kind === 'food' && entry.ref) await foodsRepository.touchRecent(userId, [entry.ref]);
    return entry;
  },

  async removeEntry(userId: string, id: string) {
    await nutritionRepository.removeEntry(userId, id);
  },

  async saveDay(userId: string, date: string, input: { waterMl?: number; closed?: boolean }) {
    checkDate(date, (await fitnessService.nutritionBase(userId)).today);
    await nutritionRepository.saveDay(userId, date, input);
    return nutritionRepository.day(userId, date);
  },

  /** Ajustes con las metas recomendadas del perfil, para mostrarlas al editar */
  async settings(userId: string) {
    const { settings, meals, target, own, recommended, base } = await context(userId);
    return {
      meals,
      custom: !!settings?.meals,
      own,
      target,
      recommended,
      habits: base.habits,
      waterMl: settings?.water_ml ?? null,
      waterSuggested: waterGoal(base.weightKg),
      glassMl: settings?.glass_ml ?? 250,
      bottleMl: settings?.bottle_ml ?? 500,
    };
  },

  async saveSettings(userId: string, s: SettingsInput) {
    const grams = [s.proteinG, s.carbsG, s.fatG];
    if (grams.some((g) => g === null) && grams.some((g) => g !== null))
      throw badRequest('VALIDATION', { fields: { proteinG: 'NUTRITION_MACROS_ALL' } });
    await nutritionRepository.saveSettings(userId, {
      meals: s.meals,
      protein_g: s.proteinG,
      carbs_g: s.carbsG,
      fat_g: s.fatG,
      water_ml: s.waterMl,
      glass_ml: s.glassMl,
      bottle_ml: s.bottleMl,
    });
    return this.settings(userId);
  },

  savedMeals(userId: string) {
    return nutritionRepository.savedMeals(userId);
  },

  async saveSavedMeal(userId: string, id: string, input: { name: string; items: SavedMealItem[] }) {
    if (!(await nutritionRepository.saveSavedMeal(userId, id, input.name, input.items))) throw new HttpError(409, 'NUTRITION_ID_TAKEN');
    return nutritionRepository.savedMeals(userId);
  },

  async removeSavedMeal(userId: string, id: string) {
    await nutritionRepository.removeSavedMeal(userId, id);
    return nutritionRepository.savedMeals(userId);
  },
};
