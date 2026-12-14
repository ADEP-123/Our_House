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
  // Repeticiones o segundos por serie (con segundos se ignoran las repeticiones)
  repsMin: z.int('TRAINING_REPS_INVALID').min(1, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID').nullable().default(null),
  repsMax: z.int('TRAINING_REPS_INVALID').min(1, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID').nullable().default(null),
  seconds: z.int('TRAINING_SECONDS_INVALID').min(1, 'TRAINING_SECONDS_INVALID').max(3600, 'TRAINING_SECONDS_INVALID').nullable().default(null),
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
  seconds: z.null().optional(),
  weightKg: z.null().optional(),
  restS: z.null().optional(),
});

/** Un ejercicio de la rutina, con todos los campos (los que no aplican en null) */
const item = z
  .discriminatedUnion('kind', [strength, cardio], 'TRAINING_KIND_INVALID')
  .transform((i) =>
    i.kind === 'strength'
      ? i.seconds !== null
        ? { ...i, repsMin: null, repsMax: null, minutes: null, distanceKm: null }
        : { ...i, minutes: null, distanceKm: null }
      : { ...i, sets: null, repsMin: null, repsMax: null, seconds: null, weightKg: null, restS: null },
  );

const routine = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1, 'TRAINING_ROUTINE_NAME_REQUIRED').max(40, 'TRAINING_ROUTINE_NAME_TOO_LONG'),
  items: z
    .array(item)
    .max(20, 'TRAINING_ROUTINE_TOO_LONG')
    .superRefine((items, ctx) =>
      items.forEach((i, n) => {
        if (i.kind === 'strength' && i.repsMin === null && i.seconds === null) {
          ctx.addIssue({ code: 'custom', path: [n, 'repsMin'], message: 'TRAINING_REPS_INVALID' });
        }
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

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'TRAINING_DATE_INVALID');
const num = (min: number, max: number, code: string) => z.number(code).min(min, code).max(max, code);
const optInt = (min: number, max: number, code: string) => z.int(code).min(min, code).max(max, code).nullable().default(null);

const sessionSet = z.strictObject({
  id: z.uuid(),
  done: z.boolean(),
  weightKg: num(0, 999.99, 'TRAINING_WEIGHT_INVALID')
    .transform((v) => Math.round(v * 100) / 100)
    .nullable()
    .default(null),
  reps: optInt(0, 500, 'TRAINING_REPS_INVALID'),
  seconds: optInt(0, 3600, 'TRAINING_SECONDS_INVALID'),
  effort: optInt(1, 3, 'TRAINING_EFFORT_INVALID'),
  minutes: num(0, 600, 'TRAINING_MINUTES_INVALID')
    .transform((v) => Math.round(v * 10) / 10)
    .nullable()
    .default(null),
  distanceKm: num(0, 999.99, 'TRAINING_DISTANCE_INVALID')
    .transform((v) => Math.round(v * 100) / 100)
    .nullable()
    .default(null),
});

const sessionExercise = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['strength', 'cardio']),
  source: z.enum(['drawn', 'custom', 'library']),
  exerciseId: z.string().min(1).max(80),
  planItemId: z.uuid().nullable().default(null),
  targetSets: optInt(1, 20, 'TRAINING_SETS_INVALID'),
  targetRepsMin: optInt(1, 100, 'TRAINING_REPS_INVALID'),
  targetRepsMax: optInt(1, 100, 'TRAINING_REPS_INVALID'),
  targetSeconds: optInt(1, 3600, 'TRAINING_SECONDS_INVALID'),
  restS: optInt(0, 600, 'TRAINING_REST_INVALID'),
  sets: z.array(sessionSet).max(30, 'TRAINING_SETS_TOO_MANY'),
});

const session = z
  .strictObject({
    planId: z.uuid().nullable().default(null),
    routineId: z.uuid().nullable().default(null),
    routineName: z.string().trim().max(40).nullable().default(null),
    date,
    startedAt: z.iso.datetime({ offset: true }).nullable().default(null),
    endedAt: z.iso.datetime({ offset: true }).nullable().default(null),
    status: z.enum(['done', 'partial']),
    loggedLater: z.boolean().default(false),
    factor: z.number().min(0.1).max(1).default(1),
    exercises: z.array(sessionExercise).max(30, 'TRAINING_ROUTINE_TOO_LONG'),
  })
  .refine(
    (s) => {
      const ids = [...s.exercises.map((e) => e.id), ...s.exercises.flatMap((e) => e.sets.map((t) => t.id))];
      return new Set(ids).size === ids.length;
    },
    { path: ['exercises'], message: 'TRAINING_ID_REPEATED' },
  );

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
trainingRoutes.get('/sessions', trainingController.sessions);
trainingRoutes.get('/last', trainingController.last);
trainingRoutes.get('/week', trainingController.week);
trainingRoutes.get('/notes', trainingController.notes);
trainingRoutes.put(
  '/notes',
  validateBody(
    z.strictObject({
      source: z.enum(['drawn', 'custom', 'library']),
      exerciseId: z.string().min(1).max(80),
      note: z
        .string()
        .trim()
        .max(200, 'TRAINING_NOTE_TOO_LONG')
        .transform((v) => v || null)
        .nullable(),
    }),
  ),
  trainingController.setNote,
);
const oneSession = Router({ mergeParams: true });
trainingRoutes.use('/sessions/:sessionId', checkIds, oneSession);
oneSession.get('/', trainingController.session);
oneSession.put('/', validateBody(session), trainingController.saveSession);
oneSession.delete('/', trainingController.removeSession);

const one = Router({ mergeParams: true });
trainingRoutes.use('/plans/:planId', checkIds, one);
one.get('/', trainingController.get);
one.put('/', validateBody(plan), trainingController.update);
one.delete('/', trainingController.remove);
one.post('/activate', trainingController.activate);
one.post('/duplicate', trainingController.duplicate);
one.post('/copy', trainingController.copy);
one.patch(
  '/items/:itemId',
  checkIds,
  validateBody(
    z.union([
      z.strictObject({ weightKg: kg }),
      z
        .strictObject({
          repsMin: z.int('TRAINING_REPS_INVALID').min(1, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID'),
          repsMax: z.int('TRAINING_REPS_INVALID').min(2, 'TRAINING_REPS_INVALID').max(100, 'TRAINING_REPS_INVALID').nullable(),
        })
        .refine((r) => r.repsMax === null || r.repsMax > r.repsMin, { path: ['repsMax'], message: 'TRAINING_REPS_RANGE' }),
      z.strictObject({
        seconds: z.int('TRAINING_SECONDS_INVALID').min(1, 'TRAINING_SECONDS_INVALID').max(3600, 'TRAINING_SECONDS_INVALID'),
      }),
    ]),
  ),
  trainingController.progress,
);
one.put('/deload', validateBody(z.strictObject({ on: z.boolean() })), trainingController.deload);
