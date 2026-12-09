import { Router } from 'express';
import { z } from 'zod';
import { fitnessController } from '../controllers/fitness.controller.js';
import { ACTIVITIES, GOALS } from '../lib/fitness.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

/** Número con 1 o 2 decimales dentro de un rango (todo llega en kg y cm) */
const measure = (min: number, max: number, code: string) =>
  z
    .number(code)
    .min(min, code)
    .max(max, code)
    .transform((n) => Math.round(n * 100) / 100);

const profile = z.strictObject({
  sex: z.enum(['male', 'female'], 'FITNESS_SEX_INVALID'),
  birthDate: z.iso.date('FITNESS_BIRTH_INVALID'),
  heightCm: measure(50, 260, 'FITNESS_HEIGHT_INVALID').transform((n) => Math.round(n * 10) / 10),
  activity: z.enum(ACTIVITIES, 'FITNESS_ACTIVITY_INVALID'),
  units: z.enum(['metric', 'imperial']),
  goal: z.enum(GOALS, 'FITNESS_GOAL_INVALID'),
  targetWeightKg: measure(20, 400, 'FITNESS_TARGET_INVALID')
    .transform((n) => Math.round(n * 10) / 10)
    .nullable()
    .default(null),
  targetDate: z.iso.date('FITNESS_TARGET_DATE_INVALID').nullable().default(null),
  adjustPct: z.int('FITNESS_ADJUST_INVALID').min(-30, 'FITNESS_ADJUST_INVALID').max(30, 'FITNESS_ADJUST_INVALID').nullable().default(null),
  shareMode: z.enum(['private', 'groups', 'members']).default('private'),
  shareNumbers: z.boolean().default(false),
  addTrainingKcal: z.boolean().default(false),
  viewers: z.array(z.uuid('FITNESS_VIEWER_INVALID')).max(100).default([]),
  weighEveryDays: z.int('FITNESS_WEIGH_INVALID').min(1, 'FITNESS_WEIGH_INVALID').max(30, 'FITNESS_WEIGH_INVALID').default(7),
  weighWeekday: z.int('FITNESS_WEIGH_INVALID').min(0, 'FITNESS_WEIGH_INVALID').max(6, 'FITNESS_WEIGH_INVALID').nullable().default(null),
  weighHour: z.int('FITNESS_WEIGH_INVALID').min(0, 'FITNESS_WEIGH_INVALID').max(23, 'FITNESS_WEIGH_INVALID').default(8),
  /** Peso de hoy (opcional, el primer pesaje al crear el perfil) */
  weightKg: measure(20, 400, 'FITNESS_WEIGHT_INVALID').nullable().optional(),
});

const fields = {
  date: z.iso.date('FITNESS_DATE_INVALID'),
  weightKg: measure(20, 400, 'FITNESS_WEIGHT_INVALID').nullable(),
  bodyFatPct: measure(2, 70, 'FITNESS_FAT_INVALID')
    .transform((n) => Math.round(n * 10) / 10)
    .nullable(),
  waistCm: measure(10, 300, 'FITNESS_MEASURE_INVALID').nullable(),
  neckCm: measure(10, 300, 'FITNESS_MEASURE_INVALID').nullable(),
  hipCm: measure(10, 300, 'FITNESS_MEASURE_INVALID').nullable(),
  armCm: measure(10, 300, 'FITNESS_MEASURE_INVALID').nullable(),
  thighCm: measure(10, 300, 'FITNESS_MEASURE_INVALID').nullable(),
  note: z
    .string()
    .trim()
    .max(200, 'FITNESS_NOTE_TOO_LONG')
    .transform((v) => v || null)
    .nullable(),
};

/** /api/fitness: Bienestar, datos de la persona (no del grupo) */
export const fitnessRoutes = Router();
fitnessRoutes.use(requireAuth);

fitnessRoutes.get('/profile', fitnessController.me);
fitnessRoutes.put('/profile', validateBody(profile), fitnessController.saveProfile);

fitnessRoutes.post(
  '/measurements',
  validateBody(
    z
      .strictObject(fields)
      .partial()
      .extend({ id: z.uuid().optional(), date: fields.date }),
  ),
  fitnessController.addMeasurement,
);
const one = Router({ mergeParams: true });
fitnessRoutes.use('/measurements/:measurementId', checkIds, one);
one.patch(
  '/',
  validateBody(
    z
      .strictObject(fields)
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'FITNESS_MEASUREMENT_EMPTY'),
  ),
  fitnessController.updateMeasurement,
);
one.delete('/', fitnessController.deleteMeasurement);

fitnessRoutes.get('/progress', fitnessController.progress);
fitnessRoutes.get('/progress/exercise', fitnessController.exerciseProgress);
fitnessRoutes.get('/progress/group', fitnessController.groupProgress);
fitnessRoutes.get('/progress/export', fitnessController.exportProgress);
fitnessRoutes.get('/achievements', fitnessController.achievements);
fitnessRoutes.get('/first-steps', fitnessController.firstSteps);
fitnessRoutes.post('/achievements/seen', fitnessController.achievementsSeen);
fitnessRoutes.get('/people', fitnessController.people);
fitnessRoutes.get('/people/:userId', checkIds, fitnessController.person);
