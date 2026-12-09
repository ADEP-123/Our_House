import { Router } from 'express';
import { z } from 'zod';
import { menuController } from '../controllers/menu.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const date = z.iso.date('MENU_DATE_INVALID');

const item = z.strictObject({
  date,
  meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  recipeId: z.uuid('MENU_RECIPE_INVALID').nullable().default(null),
  name: z
    .string()
    .trim()
    .max(80, 'MENU_NAME_TOO_LONG')
    .transform((v) => v || null)
    .nullable()
    .default(null),
  kcal: z.int('MENU_KCAL_INVALID').min(0, 'MENU_KCAL_INVALID').max(5000, 'MENU_KCAL_INVALID').nullable().default(null),
});

const shopping = z
  .strictObject({
    from: date,
    to: date,
    listId: z.uuid().nullable().default(null),
    listName: z
      .string()
      .trim()
      .max(80, 'MENU_LIST_NAME_TOO_LONG')
      .transform((v) => v || null)
      .nullable()
      .default(null),
    skip: z.array(z.string().max(60)).max(200).default([]),
  })
  .refine((s) => s.to >= s.from, { path: ['to'], message: 'MENU_DATE_INVALID' });

/** /api/families/:familyId/menu: menú semanal del grupo, quién come, copiar a mi registro y lista de compras */
export const familyMenuRoutes = Router({ mergeParams: true });
familyMenuRoutes.use(requireAuth, checkIds);
familyMenuRoutes.get('/', menuController.week);
familyMenuRoutes.post('/copy', validateBody(z.strictObject({ date })), menuController.copyDay);
familyMenuRoutes.get('/shopping', menuController.shopping);
familyMenuRoutes.post('/shopping', validateBody(shopping), menuController.toList);
const one = Router({ mergeParams: true });
familyMenuRoutes.use('/items/:itemId', checkIds, one);
one.put('/', validateBody(item), menuController.saveItem);
one.delete('/', menuController.removeItem);
one.put('/eats', validateBody(z.strictObject({ eats: z.boolean() })), menuController.setEats);
