import { Router } from 'express';
import { z } from 'zod';
import { exercisesController } from '../controllers/exercises.controller.js';
import { EQUIPMENT, MUSCLES } from '../lib/exercises.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const muscles = (min: number, max: number, code: string) =>
  z
    .array(z.enum(MUSCLES, 'EXERCISE_MUSCLE_INVALID'))
    .min(min, code)
    .max(max, code)
    .transform((list) => [...new Set(list)]);

const exercise = z.strictObject({
  name: z.string().trim().min(1, 'EXERCISE_NAME_REQUIRED').max(60, 'EXERCISE_NAME_TOO_LONG'),
  primary: muscles(1, 4, 'EXERCISE_PRIMARY_REQUIRED'),
  secondary: muscles(0, 6, 'EXERCISE_SECONDARY_INVALID').default([]),
  equipment: z
    .array(z.enum(EQUIPMENT, 'EXERCISE_EQUIPMENT_INVALID'))
    .max(EQUIPMENT.length)
    .default([])
    .transform((list) => [...new Set(list)]),
  instructions: z
    .string()
    .trim()
    .max(1500, 'EXERCISE_INSTRUCTIONS_TOO_LONG')
    .transform((v) => v || null)
    .nullable()
    .default(null),
  figureId: z.string().max(60).nullable().default(null),
  shared: z.boolean().default(false),
});

/** /api/exercises/custom: ejercicios propios (de la persona; se pueden compartir con sus grupos) */
export const exercisesRoutes = Router();
exercisesRoutes.use(requireAuth);
exercisesRoutes.get('/custom', exercisesController.list);
exercisesRoutes.post('/custom', validateBody(exercise.extend({ id: z.uuid().optional() })), exercisesController.create);
const one = Router({ mergeParams: true });
exercisesRoutes.use('/custom/:exerciseId', checkIds, one);
one.get('/', exercisesController.get);
one.put('/', validateBody(exercise), exercisesController.update);
one.delete('/', exercisesController.remove);
