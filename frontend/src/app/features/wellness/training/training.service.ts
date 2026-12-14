import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import type { Muscle } from '../exercises/muscles';
import type { PlanRoutine, Place, Weekday } from './training-calc';

export interface TrainingPlan {
  id: string;
  name: string;
  place: Place;
  warmup: boolean;
  /** Lo ven las personas de mis grupos */
  shared: boolean;
  /** Programa con el que se creó */
  program: ProgramId | null;
  active: boolean;
  /** Recuperación en curso: desde cuándo sube el volumen */
  rampStart: string | null;
  /** Semana de descarga hasta esta fecha (incluida); null = semana normal */
  deloadUntil: string | null;
  routines: PlanRoutine[];
  days: Record<Weekday, string | null>;
  updatedAt: string;
}

export type ProgramId = 'first_time' | 'recovery' | 'upper_lower' | 'ppl3' | 'ppl6';
export type ProgramGoal = 'keep' | 'lose' | 'gain_clean' | 'gain_dirty';

/** Plan que comparte alguien de mis grupos */
export interface SharedPlan extends TrainingPlan {
  owner: { id: string; nickname: string };
}

export interface ProgramResult {
  plan: TrainingPlan;
  /** Qué pasó con las calorías del perfil (null si no se pidió) */
  profile:
    | { applied: true; goal: 'lose' | 'gain'; adjustPct: number; targetCleared: boolean }
    | { applied: false; reason: 'no_profile' | 'habits' }
    | null;
}

export interface TrainingSettings {
  calendar: boolean;
  reminderHour: number;
  google: { available: boolean; connected: boolean };
}

export type PlanInput = Pick<
  TrainingPlan,
  'name' | 'place' | 'warmup' | 'shared' | 'routines' | 'days'
> & {
  id?: string;
};

export interface PlansView {
  today: string;
  plans: TrainingPlan[];
  minimums: Record<Muscle, number>;
  /** Copia guardada en el dispositivo (sin conexión) */
  offline?: boolean;
}

const CACHE_KEY = 'training:plans';

/**
 * Planes de entrenamiento (de la persona; uno activo). Crear o cambiar necesita conexión;
 * sin ella se ve la última copia guardada.
 */
@Injectable({ providedIn: 'root' })
export class TrainingService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);

  async list(): Promise<PlansView> {
    try {
      const view = await firstValueFrom(this.http.get<PlansView>('/api/training/plans'));
      void this.offlineDb.set(CACHE_KEY, view);
      return view;
    } catch (err) {
      const cached = isNetworkError(err)
        ? await this.offlineDb.get<PlansView>(CACHE_KEY)
        : undefined;
      if (cached) return { ...cached, offline: true };
      throw err;
    }
  }

  async get(id: string): Promise<TrainingPlan> {
    try {
      return (
        await firstValueFrom(this.http.get<{ plan: TrainingPlan }>(`/api/training/plans/${id}`))
      ).plan;
    } catch (err) {
      const cached = isNetworkError(err)
        ? (await this.offlineDb.get<PlansView>(CACHE_KEY))?.plans.find((p) => p.id === id)
        : undefined;
      if (cached) return cached;
      throw err;
    }
  }

  async create(input: PlanInput): Promise<TrainingPlan> {
    return this.plan(this.http.post<{ plan: TrainingPlan }>('/api/training/plans', input));
  }

  async update(id: string, input: PlanInput): Promise<TrainingPlan> {
    return this.plan(this.http.put<{ plan: TrainingPlan }>(`/api/training/plans/${id}`, input));
  }

  /** Acepta la sugerencia de subir peso (o repeticiones) en un ejercicio del plan */
  async progress(
    planId: string,
    itemId: string,
    body: { weightKg: number } | { repsMin: number; repsMax: number | null } | { seconds: number },
  ): Promise<TrainingPlan> {
    return this.plan(
      this.http.patch<{ plan: TrainingPlan }>(
        `/api/training/plans/${planId}/items/${itemId}`,
        body,
      ),
    );
  }

  remove(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/training/plans/${id}`));
  }

  activate(id: string): Promise<TrainingPlan> {
    return this.plan(
      this.http.post<{ plan: TrainingPlan }>(`/api/training/plans/${id}/activate`, {}),
    );
  }

  duplicate(id: string): Promise<TrainingPlan> {
    return this.plan(
      this.http.post<{ plan: TrainingPlan }>(`/api/training/plans/${id}/duplicate`, {}),
    );
  }

  deload(id: string, on: boolean): Promise<TrainingPlan> {
    return this.plan(
      this.http.put<{ plan: TrainingPlan }>(`/api/training/plans/${id}/deload`, { on }),
    );
  }

  async shared(): Promise<SharedPlan[]> {
    return (await firstValueFrom(this.http.get<{ plans: SharedPlan[] }>('/api/training/shared')))
      .plans;
  }

  copy(id: string): Promise<{ plan: TrainingPlan; skipped: number }> {
    return firstValueFrom(
      this.http.post<{ plan: TrainingPlan; skipped: number }>(`/api/training/plans/${id}/copy`, {}),
    );
  }

  applyProgram(input: {
    id: string;
    program: ProgramId;
    place: Place;
    goal: ProgramGoal;
    adjustCalories: boolean;
  }): Promise<ProgramResult> {
    return firstValueFrom(this.http.post<ProgramResult>('/api/training/programs', input));
  }

  settings(): Promise<TrainingSettings> {
    return firstValueFrom(this.http.get<TrainingSettings>('/api/training/settings'));
  }

  setSettings(input: { calendar: boolean; reminderHour: number }): Promise<TrainingSettings> {
    return firstValueFrom(this.http.put<TrainingSettings>('/api/training/settings', input));
  }

  async setMinimums(minimums: Partial<Record<Muscle, number>>): Promise<Record<Muscle, number>> {
    return (
      await firstValueFrom(
        this.http.put<{ minimums: Record<Muscle, number> }>('/api/training/minimums', { minimums }),
      )
    ).minimums;
  }

  private async plan(req: ReturnType<HttpClient['get']>): Promise<TrainingPlan> {
    return ((await firstValueFrom(req)) as { plan: TrainingPlan }).plan;
  }
}
