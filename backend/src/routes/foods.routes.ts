import { Router } from 'express';
import { z } from 'zod';
import { foodsController } from '../controllers/foods.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const value = (max: number) => z.number('FOOD_VALUE_INVALID').min(0, 'FOOD_VALUE_INVALID').max(max, 'FOOD_VALUE_INVALID');
const optional = (max: number) => value(max).nullable().default(null);
const text = (max: number, code: string) =>
  z
    .string()
    .trim()
    .max(max, code)
    .transform((v) => v || null)
    .nullable()
    .default(null);

const food = z.strictObject({
  name: z.string().trim().min(1, 'FOOD_NAME_REQUIRED').max(80, 'FOOD_NAME_TOO_LONG'),
  brand: text(60, 'FOOD_BRAND_TOO_LONG'),
  basis: z.enum(['g', 'ml']).default('g'),
  kcal: value(900),
  protein: value(100),
  carbs: value(100),
  fat: value(100),
  fiber: optional(100),
  sugar: optional(100),
  sodium: optional(40000),
  portions: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1, 'FOOD_PORTION_INVALID').max(40, 'FOOD_PORTION_INVALID'),
        g: z.number('FOOD_PORTION_INVALID').positive('FOOD_PORTION_INVALID').max(5000, 'FOOD_PORTION_INVALID'),
      }),
    )
    .max(10, 'FOOD_PORTION_INVALID')
    .default([]),
  barcode: z
    .string()
    .regex(/^\d{6,14}$/, 'FOOD_BARCODE_INVALID')
    .nullable()
    .default(null),
  nutriscore: z.enum(['a', 'b', 'c', 'd', 'e']).nullable().default(null),
  nova: z.int().min(1).max(4).nullable().default(null),
  shared: z.boolean().default(false),
});

/** /api/foods: alimentos propios (de la persona; se pueden compartir con sus grupos), favoritos y búsqueda en USDA */
export const foodsRoutes = Router();
foodsRoutes.use(requireAuth);
foodsRoutes.get('/', foodsController.list);
foodsRoutes.post(
  '/',
  validateBody(
    food.extend({
      id: z.uuid().optional(),
      source: z.enum(['manual', 'usda', 'off']).default('manual'),
      sourceRef: z.string().trim().max(40).nullable().default(null),
    }),
  ),
  foodsController.create,
);
foodsRoutes.put(
  '/favorites',
  validateBody(z.strictObject({ ref: z.string().regex(/^(generic:\d{5}|food:[0-9a-f-]{36})$/, 'FOOD_NOT_FOUND'), on: z.boolean() })),
  foodsController.favorite,
);
foodsRoutes.get('/usda', foodsController.usda);
const one = Router({ mergeParams: true });
foodsRoutes.use('/:foodId', checkIds, one);
one.get('/', foodsController.get);
one.put('/', validateBody(food), foodsController.update);
one.delete('/', foodsController.remove);
