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
  kind: 'weight' | 'e1rm' | 'reps';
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
  /** Copia guardada en el dispositivo (sin conexión) */
  offline?: boolean;
}

export interface CurvePoint {
  date: string;
  sessionId: string;
  weightKg: number | null;
  e1rm: number | null;
  reps: number | null;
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

  async curve(key: string, range: ProgressRange): Promise<CurvePoint[]> {
    const res = await firstValueFrom(
      this.http.get<{ points: CurvePoint[] }>('/api/fitness/progress/exercise', {
        params: { key, range },
      }),
    );
    return res.points;
  }
}
