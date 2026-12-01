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
  active: boolean;
  /** Semana de descarga hasta esta fecha (incluida); null = semana normal */
  deloadUntil: string | null;
  routines: PlanRoutine[];
  days: Record<Weekday, string | null>;
  updatedAt: string;
}

export type PlanInput = Pick<TrainingPlan, 'name' | 'place' | 'warmup' | 'routines' | 'days'> & {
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
