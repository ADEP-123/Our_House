import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import type { Nutrients } from '../nutrition/food-calc';
import type { ExerciseSource } from '../training/training-calc';
import type { Units } from '../wellness.models';

export const PROGRESS_RANGES = ['4w', '3m', '6m', '1y', 'all'] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number];

export interface Streak {
  current: number;
  best: number;
}

export interface RecordHit {
  date: string;
  sessionId: string;
  key: string;
  kind: 'weight' | 'e1rm' | 'reps' | 'seconds';
  value: number;
}

export interface ProgressView {
  today: string;
  range: ProgressRange;
  from: string;
  to: string;
  weeks: number;
  prev: { from: string; to: string } | null;
  habits: boolean;
  units: Units | null;
  body: {
    points: { date: string; weightKg: number; trendKg: number }[];
    targetKg: number | null;
    weightChange: number | null;
    prevWeightChange: number | null;
    waistChange: number | null;
    prevWaistChange: number | null;
    fatChange: number | null;
  };
  training: {
    plannedDays: number;
    compliance: { pct: number | null; done: number; planned: number };
    prevCompliance: number | null;
    streak: Streak;
    trainedDays: number;
    prevTrainedDays: number | null;
    sets: number;
    prevSets: number | null;
    volumeKg: number;
    prevVolumeKg: number | null;
    cardioMinutes: number;
    prevCardioMinutes: number | null;
    weeks: { week: string; days: number; sets: number; volumeKg: number }[];
    records: { count: number; prevCount: number | null; latest: RecordHit[] };
    doneSets: { source: ExerciseSource; exerciseId: string; sets: number }[];
    exercises: { key: string; sessions: number }[];
  };
  nutrition: {
    target: { kcal: number; protein: number; carbs: number; fat: number } | null;
    daysLogged: number;
    prevDaysLogged: number | null;
    average: Nutrients | null;
    prevAverage: Nutrients | null;
    water: { goal: number; avgMl: number | null; daysMet: number };
    streak: Streak;
  };
  thisWeek: {
    from: string;
    trainedDays: number;
    plannedDays: number;
    records: number;
    daysLogged: number;
    avgKcal: number | null;
    waterDaysMet: number;
  };
  calendar: { from: string; trained: { date: string; sessionId: string }[]; logged: string[] };
  /** Logro más reciente sin ver y cuántos más hay */
  celebrate: { latest: Achievement; more: number } | null;
  /** Copia guardada en el dispositivo (sin conexión) */
  offline?: boolean;
}

export type AchievementKind =
  'record' | 'streak' | 'goal' | 'first_training' | 'logging' | 'challenge';

export interface Achievement {
  key: string;
  kind: AchievementKind;
  date: string;
  /** { weeks } en rachas, { days } anotando, { exercise: {es, en}, recordKind, sessionId } en récords, { title } en retos */
  data: {
    weeks?: number;
    days?: number;
    exercise?: { es: string; en: string };
    recordKind?: string;
    sessionId?: string;
    title?: string;
  };
  seen?: boolean;
  person?: { id: string; nickname: string };
}

export interface GroupRow {
  person: { id: string; nickname: string; avatarUrl: string | null; avatarPreset: string | null };
  level: 'progress' | 'numbers';
  streak: number;
  compliance: number | null;
  trainedDays: number;
  loggedDays: number;
  direction: 'down' | 'up' | 'steady';
  weightChange: number | null;
}

export const CHALLENGE_METRICS = [
  'training_days',
  'cardio_minutes',
  'logged_days',
  'water_days',
  'strength_sets',
] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export interface ChallengeInput {
  title: string;
  metric: ChallengeMetric;
  target: number;
  startsOn: string;
  endsOn: string;
}

export interface Challenge extends ChallengeInput {
  id: string;
  status: 'upcoming' | 'active' | 'ended';
  total: number;
  done: boolean;
  joined: boolean;
  people: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
    avatarPreset: string | null;
    joined: boolean;
    amount: number;
  }[];
}

export interface ChallengeList {
  today: string;
  canManage: boolean;
  challenges: Challenge[];
}

export interface ExportData {
  from: string;
  to: string;
  units: Units | null;
  measurements: {
    date: string;
    weightKg: number | null;
    trendKg: number | null;
    bodyFatPct: number | null;
    estimatedFatPct: number | null;
    waistCm: number | null;
    neckCm: number | null;
    hipCm: number | null;
    armCm: number | null;
    thighCm: number | null;
    note: string | null;
  }[];
  sessions: {
    date: string;
    routine: string | null;
    status: 'done' | 'partial';
    minutes: number | null;
    kcal: number | null;
    loggedLater: boolean;
  }[];
  sets: {
    date: string;
    routine: string | null;
    source: ExerciseSource;
    exerciseId: string;
    kind: 'strength' | 'cardio';
    n: number;
    done: boolean;
    weightKg: number | null;
    reps: number | null;
    seconds: number | null;
    effort: number | null;
    minutes: number | null;
    distanceKm: number | null;
  }[];
  meals: ({
    date: string;
    meal: string;
    name: string;
    amount: number | null;
    unit: string | null;
    label: string | null;
  } & Nutrients)[];
  days: {
    date: string;
    waterMl: number;
    closed: boolean;
    kcal: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
  }[];
}

export interface CurvePoint {
  date: string;
  sessionId: string;
  weightKg: number | null;
  e1rm: number | null;
  reps: number | null;
  /** Más tiempo aguantado (por tiempo) */
  seconds: number | null;
}

/** Dashboard de progreso; sin conexión se muestra la última copia de cada período (solo lectura) */
@Injectable({ providedIn: 'root' })
export class ProgressService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);

  async overview(range: ProgressRange): Promise<ProgressView> {
    const key = `wellness:progress:${range}`;
    try {
      const view = await firstValueFrom(
        this.http.get<ProgressView>('/api/fitness/progress', { params: { range } }),
      );
      void this.offlineDb.set(key, view);
      return view;
    } catch (err) {
      const cached = isNetworkError(err) ? await this.offlineDb.get<ProgressView>(key) : undefined;
      if (cached) return { ...cached, offline: true };
      throw err;
    }
  }

  group(range: ProgressRange): Promise<{ people: GroupRow[] }> {
    return firstValueFrom(
      this.http.get<{ people: GroupRow[] }>('/api/fitness/progress/group', { params: { range } }),
    );
  }

  exportData(range: ProgressRange): Promise<ExportData> {
    return firstValueFrom(
      this.http.get<ExportData>('/api/fitness/progress/export', { params: { range } }),
    );
  }

  achievements(): Promise<{ mine: Achievement[]; group: Achievement[] }> {
    return firstValueFrom(
      this.http.get<{ mine: Achievement[]; group: Achievement[] }>('/api/fitness/achievements'),
    );
  }

  seen(): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/fitness/achievements/seen', {}));
  }

  challenges(familyId: string): Promise<ChallengeList> {
    return firstValueFrom(this.http.get<ChallengeList>(`/api/families/${familyId}/challenges`));
  }

  saveChallenge(familyId: string, id: string, input: ChallengeInput): Promise<ChallengeList> {
    return firstValueFrom(
      this.http.put<ChallengeList>(`/api/families/${familyId}/challenges/${id}`, input),
    );
  }

  removeChallenge(familyId: string, id: string): Promise<ChallengeList> {
    return firstValueFrom(
      this.http.delete<ChallengeList>(`/api/families/${familyId}/challenges/${id}`),
    );
  }

  join(familyId: string, id: string, joined: boolean): Promise<ChallengeList> {
    return firstValueFrom(
      this.http.put<ChallengeList>(`/api/families/${familyId}/challenges/${id}/joined`, { joined }),
    );
  }

  async curve(key: string, range: ProgressRange): Promise<CurvePoint[]> {
    const res = await firstValueFrom(
      this.http.get<{ points: CurvePoint[] }>('/api/fitness/progress/exercise', {
        params: { key, range },
      }),
    );
    return res.points;
  }
}
