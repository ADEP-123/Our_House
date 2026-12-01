import { Router } from 'express';
import { z } from 'zod';
import { trainingController } from '../controllers/training.controller.js';
import { MUSCLES } from '../lib/exercises.js';
import { PROGRAMS, PROGRAM_GOALS } from '../lib/programs.js';
import { checkIds } from '../lib/route-ids.js';
import { WEEKDAYS } from '../lib/training.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const base = {
  id: z.uuid(),
  source: z.enum(['drawn', 'custom', 'library']),
  exerciseId: z.string().min(1).max(80),
};
const kg = z
  .number()
  .positive()
  .lt(1000)
  .transform((v) => Math.round(v * 100) / 100);

const strength = z.strictObject({
  ...base,
  kind: z.literal('strength'),
  sets: z.int('TRAINING_SETS_INVALID').min(1, 'TRAINING_SETS_INVALID').max(20, 'TRAINING_SETS_INVALID'),
  repsMin: z.int('TRAINING_REPS_INVALID').min(1, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID'),
  repsMax: z.int('TRAINING_REPS_INVALID').min(1, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID').nullable().default(null),
  weightKg: kg.nullable().default(null),
  restS: z.int('TRAINING_REST_INVALID').min(0, 'TRAINING_REST_INVALID').max(600, 'TRAINING_REST_INVALID').default(90),
  // El editor manda todos los campos: los de cardio llegan en null
  minutes: z.null().optional(),
  distanceKm: z.null().optional(),
});

const cardio = z.strictObject({
  ...base,
  kind: z.literal('cardio'),
  minutes: z.int('TRAINING_MINUTES_INVALID').min(1, 'TRAINING_MINUTES_INVALID').max(600, 'TRAINING_MINUTES_INVALID'),
  distanceKm: kg.nullable().default(null),
  sets: z.null().optional(),
  repsMin: z.null().optional(),
  repsMax: z.null().optional(),
  weightKg: z.null().optional(),
  restS: z.null().optional(),
});

/** Un ejercicio de la rutina, con todos los campos (los que no aplican en null) */
const item = z
  .discriminatedUnion('kind', [strength, cardio], 'TRAINING_KIND_INVALID')
  .transform((i) =>
    i.kind === 'strength'
      ? { ...i, minutes: null, distanceKm: null }
      : { ...i, sets: null, repsMin: null, repsMax: null, weightKg: null, restS: null },
  );

const routine = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1, 'TRAINING_ROUTINE_NAME_REQUIRED').max(40, 'TRAINING_ROUTINE_NAME_TOO_LONG'),
  items: z
    .array(item)
    .max(20, 'TRAINING_ROUTINE_TOO_LONG')
    .superRefine((items, ctx) =>
      items.forEach((i, n) => {
        if (i.repsMax !== null && i.repsMin !== null && i.repsMax <= i.repsMin) {
          ctx.addIssue({ code: 'custom', path: [n, 'repsMax'], message: 'TRAINING_REPS_RANGE' });
        }
      }),
    ),
});

const planFields = {
  name: z.string().trim().min(1, 'TRAINING_NAME_REQUIRED').max(60, 'TRAINING_NAME_TOO_LONG'),
  place: z.enum(['home', 'gym']).default('gym'),
  warmup: z.boolean().default(true),
  shared: z.boolean().default(false),
  routines: z.array(routine).max(7, 'TRAINING_ROUTINES_TOO_MANY'),
  days: z
    .partialRecord(z.enum(WEEKDAYS.map(String) as ['1']), z.uuid().nullable())
    .default({})
    .transform((d) => Object.fromEntries(WEEKDAYS.map((w) => [w, d[String(w) as '1'] ?? null]))),
};

/** Ids de rutinas y ejercicios sin repetir dentro del plan */
const uniqueIds = (p: { routines: { id: string; items: { id: string }[] }[] }) => {
  const items = p.routines.flatMap((r) => r.items.map((i) => i.id));
  return new Set(p.routines.map((r) => r.id)).size === p.routines.length && new Set(items).size === items.length;
};
const repeated = { path: ['routines'], message: 'TRAINING_ID_REPEATED' };

const plan = z.strictObject(planFields).refine(uniqueIds, repeated);
const newPlan = z.strictObject({ ...planFields, id: z.uuid().optional() }).refine(uniqueIds, repeated);

const minimums = z.strictObject({
  minimums: z.partialRecord(
    z.enum(MUSCLES, 'TRAINING_MUSCLE_INVALID'),
    z.int('TRAINING_MINIMUM_INVALID').min(0, 'TRAINING_MINIMUM_INVALID').max(40, 'TRAINING_MINIMUM_INVALID'),
  ),
});

/** /api/training: planes de entrenamiento de la persona (varios, uno activo) y mínimos por grupo muscular */
export const trainingRoutes = Router();
trainingRoutes.use(requireAuth);
trainingRoutes.get('/plans', trainingController.list);
trainingRoutes.post('/plans', validateBody(newPlan), trainingController.create);
trainingRoutes.get('/minimums', trainingController.minimums);
trainingRoutes.get('/shared', trainingController.shared);
trainingRoutes.post(
  '/programs',
  validateBody(
    z.strictObject({
      id: z.uuid().optional(),
      program: z.enum(PROGRAMS, 'TRAINING_PROGRAM_INVALID'),
      place: z.enum(['home', 'gym']),
      goal: z.enum(PROGRAM_GOALS, 'TRAINING_GOAL_INVALID'),
      adjustCalories: z.boolean().default(false),
    }),
  ),
  trainingController.applyProgram,
);
trainingRoutes.get('/settings', trainingController.settings);
trainingRoutes.put(
  '/settings',
  validateBody(
    z.strictObject({
      calendar: z.boolean(),
      reminderHour: z.int('TRAINING_HOUR_INVALID').min(0, 'TRAINING_HOUR_INVALID').max(23, 'TRAINING_HOUR_INVALID'),
    }),
  ),
  trainingController.setSettings,
);
trainingRoutes.put('/minimums', validateBody(minimums), trainingController.setMinimums);
const one = Router({ mergeParams: true });
trainingRoutes.use('/plans/:planId', checkIds, one);
one.get('/', trainingController.get);
one.put('/', validateBody(plan), trainingController.update);
one.delete('/', trainingController.remove);
one.post('/activate', trainingController.activate);
one.post('/duplicate', trainingController.duplicate);
one.post('/copy', trainingController.copy);
one.put('/deload', validateBody(z.strictObject({ on: z.boolean() })), trainingController.deload);
