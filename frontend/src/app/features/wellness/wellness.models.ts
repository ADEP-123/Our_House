import type { Activity, FitnessPlan, Goal, Sex } from './fitness-calc';

export type Units = 'metric' | 'imperial';
export type ShareMode = 'private' | 'groups' | 'members';
export type HabitsReason = 'supervised' | 'minor' | null;

export interface FitnessProfile {
  sex: Sex;
  birthDate: string;
  heightCm: number;
  activity: Activity;
  units: Units;
  goal: Goal;
  targetWeightKg: number | null;
  targetDate: string | null;
  adjustPct: number | null;
  goalStartedOn: string;
  shareMode: ShareMode;
  shareNumbers: boolean;
  /** Sumar las calorías del entrenamiento al presupuesto del día (se aplica en el plan nutricional) */
  addTrainingKcal: boolean;
  weighEveryDays: number;
  weighWeekday: number | null;
  weighHour: number;
  viewers: string[];
}

export type ProfileInput = Omit<FitnessProfile, 'goalStartedOn'> & { weightKg?: number | null };

export interface Measurement {
  id: string;
  date: string;
  weightKg: number | null;
  /** Tendencia del peso ese día (media móvil) */
  trendKg: number | null;
  bodyFatPct: number | null;
  /** % de grasa estimado con las medidas de ese día */
  estimatedFatPct: number | null;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  note: string | null;
}

export type MeasurementInput = Partial<Omit<Measurement, 'id' | 'trendKg' | 'estimatedFatPct'>> & {
  id?: string;
  date: string;
};

export interface Person {
  id: string;
  nickname: string;
  firstName: string | null;
  avatarUrl: string | null;
  avatarPreset: string | null;
}

export interface FitnessMe {
  today: string;
  profile: FitnessProfile | null;
  habits: HabitsReason;
  plan: FitnessPlan | null;
  weigh: { next: string; due: boolean } | null;
  measurements: Measurement[];
  contacts: Person[];
  /** Copia guardada en el dispositivo (sin conexión) */
  offline?: boolean;
}

/** Lo que ve alguien a quien se le comparte (sin cifras) */
export interface SharedSummary {
  goal: Goal;
  progress: { pct: number; reached: boolean } | null;
  direction: 'down' | 'up' | 'steady';
  lastWeighIn: string | null;
}

export interface SharedPerson extends Person, SharedSummary {
  level: 'progress' | 'numbers';
}

export interface PersonView extends SharedSummary {
  person: Person & { level: 'progress' | 'numbers' };
  habits: HabitsReason;
  /** Solo con cifras */
  units?: Units;
  heightCm?: number;
  plan?: FitnessPlan;
  measurements?: Measurement[];
}
