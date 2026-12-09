import { Router } from 'express';
import { z } from 'zod';
import { recipesController } from '../controllers/recipes.controller.js';
import { RECIPE_TAGS } from '../lib/foods.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const value = (max: number) =>
  z.number('RECIPE_VALUE_INVALID').min(0, 'RECIPE_VALUE_INVALID').max(max, 'RECIPE_VALUE_INVALID').nullable().default(null);

const recipe = z.strictObject({
  name: z.string().trim().min(1, 'RECIPE_NAME_REQUIRED').max(80, 'RECIPE_NAME_TOO_LONG'),
  mode: z.enum(['totals', 'ingredients']),
  servings: z.number('RECIPE_SERVINGS_INVALID').positive('RECIPE_SERVINGS_INVALID').max(100, 'RECIPE_SERVINGS_INVALID'),
  cookedG: z.number('RECIPE_COOKED_INVALID').positive('RECIPE_COOKED_INVALID').max(50000, 'RECIPE_COOKED_INVALID').nullable().default(null),
  // Solo en modo totales: por porción
  kcal: value(5000),
  protein: value(1000),
  carbs: value(1000),
  fat: value(1000),
  fiber: value(1000),
  sugar: value(1000),
  sodium: value(100000),
  ingredients: z
    .array(
      z.strictObject({
        ref: z.string().regex(/^(generic:\d{5}|food:[0-9a-f-]{36})$/, 'RECIPE_INGREDIENT_INVALID'),
        amount: z.number('RECIPE_AMOUNT_INVALID').positive('RECIPE_AMOUNT_INVALID').max(10000, 'RECIPE_AMOUNT_INVALID'),
        label: z
          .string()
          .trim()
          .max(40)
          .transform((v) => v || null)
          .nullable()
          .default(null),
      }),
    )
    .max(40, 'RECIPE_INGREDIENTS_LIMIT')
    .default([]),
  tags: z
    .array(z.enum(RECIPE_TAGS, 'RECIPE_TAG_INVALID'))
    .max(RECIPE_TAGS.length)
    .default([])
    .transform((t) => [...new Set(t)]),
  instructions: z
    .string()
    .trim()
    .max(3000, 'RECIPE_INSTRUCTIONS_TOO_LONG')
    .transform((v) => v || null)
    .nullable()
    .default(null),
  shared: z.boolean().default(false),
});

/** /api/recipes: recetas propias (se pueden compartir con los grupos; las de otros se copian) */
export const recipesRoutes = Router();
recipesRoutes.use(requireAuth);
recipesRoutes.get('/', recipesController.list);
recipesRoutes.post('/', validateBody(recipe.extend({ id: z.uuid().optional() })), recipesController.create);
const one = Router({ mergeParams: true });
recipesRoutes.use('/:recipeId', checkIds, one);
one.get('/', recipesController.get);
one.put('/', validateBody(recipe), recipesController.update);
one.delete('/', recipesController.remove);
one.post('/copy', recipesController.copy);
