import { Router } from 'express';
import { z } from 'zod';
import { nutritionController } from '../controllers/nutrition.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const value = (max: number) => z.number('NUTRITION_VALUE_INVALID').min(0, 'NUTRITION_VALUE_INVALID').max(max, 'NUTRITION_VALUE_INVALID');
const optional = (max: number) => value(max).nullable().default(null);

/** Lo anotado (alimento, receta o "solo calorías"), con los valores ya calculados para la cantidad */
const item = z.strictObject({
  kind: z.enum(['food', 'recipe', 'quick']),
  ref: z
    .string()
    .regex(/^(generic:\d{5}|food:[0-9a-f-]{36}|recipe:[0-9a-f-]{36})$/, 'NUTRITION_REF_INVALID')
    .nullable()
    .default(null),
  name: z.string().trim().min(1, 'NUTRITION_NAME_REQUIRED').max(80, 'NUTRITION_NAME_TOO_LONG'),
  amount: z.number().positive('NUTRITION_AMOUNT_INVALID').max(100000, 'NUTRITION_AMOUNT_INVALID').nullable().default(null),
  unit: z.enum(['g', 'ml', 'serving']).nullable().default(null),
  label: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v || null)
    .nullable()
    .default(null),
  kcal: value(10000),
  protein: value(1000).default(0),
  carbs: value(2000).default(0),
  fat: value(1000).default(0),
  fiber: optional(1000),
  sugar: optional(2000),
  sodium: optional(100000),
});

const entry = item
  .extend({
    date: z.iso.date('NUTRITION_DATE_INVALID'),
    meal: z.string().trim().min(1).max(20, 'NUTRITION_MEAL_INVALID'),
  })
  .refine((e) => e.kind === 'quick' || e.ref !== null, { path: ['ref'], message: 'NUTRITION_REF_INVALID' });

const settings = z.strictObject({
  meals: z
    .array(
      z.strictObject({
        id: z.string().trim().min(1).max(20),
        name: z.string().trim().min(1, 'NUTRITION_MEAL_NAME_REQUIRED').max(30, 'NUTRITION_MEAL_NAME_TOO_LONG'),
      }),
    )
    .min(3, 'NUTRITION_MEALS_COUNT')
    .max(6, 'NUTRITION_MEALS_COUNT')
    .refine((m) => new Set(m.map((x) => x.id)).size === m.length, 'NUTRITION_MEALS_COUNT')
    .nullable()
    .default(null),
  proteinG: z.int().min(0).max(1000).nullable().default(null),
  carbsG: z.int().min(0).max(2000).nullable().default(null),
  fatG: z.int().min(0).max(1000).nullable().default(null),
  waterMl: z.int().min(250, 'NUTRITION_WATER_INVALID').max(10000, 'NUTRITION_WATER_INVALID').nullable().default(null),
  glassMl: z.int().min(50).max(2000).default(250),
  bottleMl: z.int().min(50).max(3000).default(500),
});

/** /api/nutrition: registro diario de comidas y agua, ajustes y comidas guardadas */
export const nutritionRoutes = Router();
nutritionRoutes.use(requireAuth);
nutritionRoutes.get('/summary', nutritionController.summary);
nutritionRoutes.get('/settings', nutritionController.settings);
nutritionRoutes.put('/settings', validateBody(settings), nutritionController.saveSettings);
nutritionRoutes.get('/days/:date', nutritionController.day);
nutritionRoutes.put(
  '/days/:date',
  validateBody(z.strictObject({ waterMl: z.int().min(0).max(20000).optional(), closed: z.boolean().optional() })),
  nutritionController.saveDay,
);
nutritionRoutes.put('/entries/:entryId', checkIds, validateBody(entry), nutritionController.saveEntry);
nutritionRoutes.delete('/entries/:entryId', checkIds, nutritionController.removeEntry);
nutritionRoutes.post(
  '/shares',
  validateBody(
    z.strictObject({
      date: z.iso.date('NUTRITION_DATE_INVALID'),
      meal: z.string().trim().min(1).max(20),
      recipeId: z.uuid('NUTRITION_REF_INVALID'),
      to: z.array(z.uuid('NUTRITION_SHARE_PEOPLE')).min(1, 'NUTRITION_SHARE_PEOPLE').max(20),
    }),
  ),
  nutritionController.share,
);
nutritionRoutes.post(
  '/shares/:shareId',
  checkIds,
  validateBody(
    z.union([
      z.strictObject({ skip: z.literal(true) }),
      z.strictObject({
        amount: z.number().positive('NUTRITION_AMOUNT_INVALID').max(5000, 'NUTRITION_AMOUNT_INVALID'),
        unit: z.enum(['serving', 'g']),
      }),
    ]),
  ),
  nutritionController.answerShare,
);
nutritionRoutes.get('/saved-meals', nutritionController.savedMeals);
nutritionRoutes.put(
  '/saved-meals/:mealId',
  checkIds,
  validateBody(
    z.strictObject({
      name: z.string().trim().min(1, 'NUTRITION_NAME_REQUIRED').max(60, 'NUTRITION_NAME_TOO_LONG'),
      items: z.array(item).min(1).max(20),
    }),
  ),
  nutritionController.saveSavedMeal,
);
nutritionRoutes.delete('/saved-meals/:mealId', checkIds, nutritionController.removeSavedMeal);
