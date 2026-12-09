import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import type { EquipmentId, Muscle } from './muscles';

export interface CustomExercise {
  id: string;
  name: string;
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
  instructions: string | null;
  /** Ejercicio dibujado que sirve de figura de referencia */
  figureId: string | null;
  shared: boolean;
  owner: { id: string; nickname: string };
  mine: boolean;
}

export type CustomExerciseInput = Pick<
  CustomExercise,
  'name' | 'primary' | 'secondary' | 'equipment' | 'instructions' | 'figureId' | 'shared'
> & { id?: string };

const CACHE_KEY = 'exercises:custom';

/**
 * Ejercicios propios (míos y los que comparten las personas de mis grupos).
 * Crear, cambiar y borrar necesitan conexión; sin ella la lista sale de la copia del dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class CustomExercisesService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);

  async list(): Promise<{ exercises: CustomExercise[]; offline: boolean }> {
    try {
      const { exercises } = await firstValueFrom(
        this.http.get<{ exercises: CustomExercise[] }>('/api/exercises/custom'),
      );
      void this.offlineDb.set(CACHE_KEY, exercises);
      return { exercises, offline: false };
    } catch (err) {
      const cached = isNetworkError(err)
        ? await this.offlineDb.get<CustomExercise[]>(CACHE_KEY)
        : undefined;
      if (cached) return { exercises: cached, offline: true };
      throw err;
    }
  }

  async get(id: string): Promise<CustomExercise> {
    try {
      return (
        await firstValueFrom(
          this.http.get<{ exercise: CustomExercise }>(`/api/exercises/custom/${id}`),
        )
      ).exercise;
    } catch (err) {
      const cached = isNetworkError(err)
        ? (await this.offlineDb.get<CustomExercise[]>(CACHE_KEY))?.find((e) => e.id === id)
        : undefined;
      if (cached) return cached;
      throw err;
    }
  }

  async create(input: CustomExerciseInput): Promise<CustomExercise> {
    return (
      await firstValueFrom(
        this.http.post<{ exercise: CustomExercise }>('/api/exercises/custom', input),
      )
    ).exercise;
  }

  async update(id: string, input: CustomExerciseInput): Promise<CustomExercise> {
    return (
      await firstValueFrom(
        this.http.put<{ exercise: CustomExercise }>(`/api/exercises/custom/${id}`, input),
      )
    ).exercise;
  }

  remove(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/exercises/custom/${id}`));
  }
}
