/** Bienestar: grupos musculares, equipo, ejercicios dibujados y de biblioteca (los mismos que el frontend) */
export const MUSCLES = [
  'chest',
  'lats',
  'traps',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = ['bodyweight', 'dumbbell', 'barbell', 'bench', 'pullup_bar', 'cable', 'machine', 'band', 'kettlebell'] as const;
export type EquipmentId = (typeof EQUIPMENT)[number];

export interface DrawnExercise {
  id: string;
  name: { es: string; en: string };
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
}

/** Un ejercicio de la biblioteca (Free Exercise DB); mismas formas que los dibujados */
export type LibraryExercise = DrawnExercise;
