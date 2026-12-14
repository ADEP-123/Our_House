/**
 * Programas para empezar: plantillas de plan semanal con ejercicios dibujados (tienen animación).
 * Cada ejercicio tiene una opción de gimnasio y otra de casa (peso corporal, mancuernas, bandas, banco, barra de dominadas).
 * No usan ejercicios que se miden en segundos (plancha). El objetivo define el rango de repeticiones; "Primera vez" siempre usa 10-12 para aprender la técnica.
 */
import type { PlanItem, PlanRoutine, Place, Weekday } from './training.js';

export const PROGRAMS = ['first_time', 'recovery', 'upper_lower', 'ppl3', 'ppl6'] as const;
export type ProgramId = (typeof PROGRAMS)[number];

/** keep = solo entrenar (no cambia calorías); los demás ajustan el perfil físico */
export const PROGRAM_GOALS = ['keep', 'lose', 'gain_clean', 'gain_dirty'] as const;
export type ProgramGoal = (typeof PROGRAM_GOALS)[number];

/** Ajuste de calorías del perfil para cada objetivo */
export const GOAL_CALORIES: Record<Exclude<ProgramGoal, 'keep'>, { goal: 'lose' | 'gain'; adjustPct: number }> = {
  lose: { goal: 'lose', adjustPct: -20 },
  gain_clean: { goal: 'gain', adjustPct: 10 },
  gain_dirty: { goal: 'gain', adjustPct: 20 },
};

type Kind = 'compound' | 'isolation';
type Text = { es: string; en: string };

interface Slot {
  gym: string;
  home: string;
  sets: number;
  kind: Kind;
}

interface RoutineTemplate {
  key: string;
  name: Text;
  slots: Slot[];
}

interface ProgramTemplate {
  name: Text;
  routines: RoutineTemplate[];
  /** Rutina (key) de cada día; sin día = descanso */
  days: Partial<Record<Weekday, string>>;
  /** Recuperación: volumen que sube por semanas */
  ramp?: boolean;
}

/** Repeticiones por objetivo: [mín, máx] para básicos (compound) y aislamiento */
const REPS: Record<ProgramGoal, Record<Kind, [number, number]>> = {
  keep: { compound: [8, 12], isolation: [10, 15] },
  lose: { compound: [8, 12], isolation: [12, 15] },
  gain_clean: { compound: [6, 10], isolation: [10, 12] },
  gain_dirty: { compound: [5, 8], isolation: [8, 12] },
};
const REST: Record<Kind, number> = { compound: 120, isolation: 75 };

const s = (gym: string, home: string, sets: number, kind: Kind = 'compound'): Slot => ({ gym, home, sets, kind });
const iso = (gym: string, home: string, sets: number) => s(gym, home, sets, 'isolation');

// ---------- Rutinas ----------

const FULL_A: RoutineTemplate = {
  key: 'A',
  name: { es: 'Cuerpo completo A', en: 'Full body A' },
  slots: [
    s('leg_press', 'goblet_squat', 3),
    s('chest_press_machine', 'push_up', 3),
    s('lat_pulldown', 'dumbbell_row', 3),
    s('shoulder_press_machine', 'dumbbell_shoulder_press', 2),
    iso('crunch', 'crunch', 2),
  ],
};

const FULL_B: RoutineTemplate = {
  key: 'B',
  name: { es: 'Cuerpo completo B', en: 'Full body B' },
  slots: [
    s('lying_leg_curl', 'romanian_deadlift', 3, 'isolation'),
    s('glute_bridge', 'glute_bridge', 2),
    s('seated_cable_row', 'band_row', 3),
    s('dumbbell_bench_press', 'dumbbell_bench_press', 3),
    iso('cable_curl', 'dumbbell_curl', 2),
    iso('triceps_pushdown', 'overhead_triceps_extension', 2),
    iso('calf_raise_machine', 'calf_raise', 2),
    iso('knee_raise', 'leg_raise', 2),
  ],
};

const STRONG_A: RoutineTemplate = {
  key: 'A',
  name: { es: 'Cuerpo completo A', en: 'Full body A' },
  slots: [
    s('back_squat', 'goblet_squat', 3),
    s('bench_press', 'dumbbell_bench_press', 3),
    s('barbell_row', 'dumbbell_row', 3),
    s('overhead_press', 'dumbbell_shoulder_press', 3),
    iso('calf_raise_machine', 'calf_raise', 3),
    iso('crunch', 'crunch', 3),
  ],
};

const STRONG_B: RoutineTemplate = {
  key: 'B',
  name: { es: 'Cuerpo completo B', en: 'Full body B' },
  slots: [
    s('deadlift', 'romanian_deadlift', 3),
    s('incline_bench_press', 'push_up', 3),
    s('lat_pulldown', 'pull_up', 3),
    iso('lateral_raise', 'lateral_raise', 3),
    iso('dumbbell_curl', 'dumbbell_curl', 2),
    iso('triceps_pushdown', 'overhead_triceps_extension', 2),
    iso('leg_raise', 'leg_raise', 3),
  ],
};

const UPPER_A: RoutineTemplate = {
  key: 'UA',
  name: { es: 'Torso A', en: 'Upper A' },
  slots: [
    s('bench_press', 'dumbbell_bench_press', 4),
    s('barbell_row', 'dumbbell_row', 4),
    s('overhead_press', 'dumbbell_shoulder_press', 3),
    s('lat_pulldown', 'pull_up', 3),
    iso('dumbbell_curl', 'dumbbell_curl', 3),
    iso('triceps_pushdown', 'overhead_triceps_extension', 3),
  ],
};

const LOWER_A: RoutineTemplate = {
  key: 'LA',
  name: { es: 'Pierna A', en: 'Lower A' },
  slots: [
    s('back_squat', 'goblet_squat', 4),
    s('romanian_deadlift', 'romanian_deadlift', 3),
    s('leg_press', 'bulgarian_split_squat', 3),
    iso('lying_leg_curl', 'glute_bridge', 3),
    iso('calf_raise_machine', 'calf_raise', 4),
    iso('knee_raise', 'leg_raise', 3),
  ],
};

const UPPER_B: RoutineTemplate = {
  key: 'UB',
  name: { es: 'Torso B', en: 'Upper B' },
  slots: [
    s('incline_bench_press', 'push_up', 4),
    s('seated_cable_row', 'band_row', 4),
    iso('lateral_raise', 'lateral_raise', 3),
    iso('face_pull', 'band_pull_apart', 3),
    iso('barbell_curl', 'band_curl', 3),
    iso('skull_crusher', 'triceps_kickback', 3),
  ],
};

const LOWER_B: RoutineTemplate = {
  key: 'LB',
  name: { es: 'Pierna B', en: 'Lower B' },
  slots: [
    s('deadlift', 'romanian_deadlift', 3),
    iso('leg_extension', 'lunge', 3),
    s('hip_thrust', 'glute_bridge', 3),
    iso('cable_hip_adduction', 'lateral_lunge', 2),
    iso('calf_raise_machine', 'calf_raise', 4),
    iso('leg_raise', 'leg_raise', 3),
  ],
};

const PUSH: RoutineTemplate = {
  key: 'PU',
  name: { es: 'Empuje', en: 'Push' },
  slots: [
    s('bench_press', 'dumbbell_bench_press', 4),
    s('overhead_press', 'dumbbell_shoulder_press', 3),
    s('incline_bench_press', 'push_up', 3),
    iso('lateral_raise', 'lateral_raise', 3),
    iso('triceps_pushdown', 'overhead_triceps_extension', 3),
    iso('cable_crossover', 'bench_dip', 2),
  ],
};

const PULL: RoutineTemplate = {
  key: 'PL',
  name: { es: 'Tirón', en: 'Pull' },
  slots: [
    s('deadlift', 'romanian_deadlift', 3),
    s('lat_pulldown', 'pull_up', 4),
    s('barbell_row', 'dumbbell_row', 3),
    iso('face_pull', 'band_pull_apart', 3),
    iso('barbell_curl', 'dumbbell_curl', 3),
    iso('shrug', 'shrug', 3),
  ],
};

const LEGS: RoutineTemplate = {
  key: 'LE',
  name: { es: 'Pierna', en: 'Legs' },
  slots: [
    s('back_squat', 'goblet_squat', 4),
    s('romanian_deadlift', 'romanian_deadlift', 3),
    s('leg_press', 'bulgarian_split_squat', 3),
    iso('lying_leg_curl', 'glute_bridge', 3),
    iso('calf_raise_machine', 'calf_raise', 4),
    iso('crunch', 'crunch', 3),
  ],
};

export const PROGRAM_TEMPLATES: Record<ProgramId, ProgramTemplate> = {
  first_time: {
    name: { es: 'Primera vez', en: 'First time' },
    routines: [FULL_A, FULL_B],
    days: { 1: 'A', 3: 'B', 5: 'A' },
  },
  recovery: {
    name: { es: 'Recuperación', en: 'Coming back' },
    routines: [STRONG_A, STRONG_B],
    days: { 1: 'A', 3: 'B', 5: 'A' },
    ramp: true,
  },
  upper_lower: {
    name: { es: 'Torso y pierna', en: 'Upper and lower' },
    routines: [UPPER_A, LOWER_A, UPPER_B, LOWER_B],
    days: { 1: 'UA', 2: 'LA', 4: 'UB', 5: 'LB' },
  },
  ppl3: {
    name: { es: 'Empuje, tirón, pierna (3 días)', en: 'Push, pull, legs (3 days)' },
    routines: [PUSH, PULL, LEGS],
    days: { 1: 'PU', 3: 'PL', 5: 'LE' },
  },
  ppl6: {
    name: { es: 'Empuje, tirón, pierna (6 días)', en: 'Push, pull, legs (6 days)' },
    routines: [PUSH, PULL, LEGS],
    days: { 1: 'PU', 2: 'PL', 3: 'LE', 4: 'PU', 5: 'PL', 6: 'LE' },
  },
};

/** Todos los ejercicios que usan los programas (para comprobar que existen) */
export const programExerciseIds = (): string[] => [
  ...new Set(Object.values(PROGRAM_TEMPLATES).flatMap((p) => p.routines.flatMap((r) => r.slots.flatMap((x) => [x.gym, x.home])))),
];

/** Arma el contenido del plan (rutinas e ítems con ids nuevos, días) en el idioma de la persona */
export function buildProgram(
  id: ProgramId,
  place: Place,
  goal: ProgramGoal,
  locale: 'es' | 'en',
  newId: () => string,
): { name: string; routines: PlanRoutine[]; days: Record<Weekday, string | null>; ramp: boolean } {
  const t = PROGRAM_TEMPLATES[id];
  const reps = id === 'first_time' ? { compound: [10, 12], isolation: [10, 12] } : REPS[goal];
  const ids = new Map(t.routines.map((r) => [r.key, newId()]));
  const routines = t.routines.map<PlanRoutine>((r) => ({
    id: ids.get(r.key)!,
    name: r.name[locale],
    items: r.slots.map<PlanItem>((slot) => {
      const [min, max] = reps[slot.kind] as [number, number];
      return {
        id: newId(),
        kind: 'strength',
        source: 'drawn',
        exerciseId: place === 'gym' ? slot.gym : slot.home,
        sets: slot.sets,
        repsMin: min,
        repsMax: max,
        seconds: null,
        weightKg: null,
        restS: id === 'first_time' ? 90 : REST[slot.kind],
        minutes: null,
        distanceKm: null,
      };
    }),
  }));
  const days = Object.fromEntries(([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => [d, t.days[d] ? ids.get(t.days[d]!)! : null])) as Record<
    Weekday,
    string | null
  >;
  return { name: t.name[locale], routines, days, ramp: !!t.ramp };
}
