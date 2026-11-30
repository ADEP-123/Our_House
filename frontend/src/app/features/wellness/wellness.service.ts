import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../core/offline/network';
import { OfflineDb } from '../../core/offline/offline-db.service';
import {
  FitnessMe,
  MeasurementInput,
  PersonView,
  ProfileInput,
  SharedPerson,
} from './wellness.models';

const CACHE_KEY = 'wellness:me';

/**
 * Bienestar: perfil físico y medidas de la persona. Los cambios necesitan conexión;
 * sin ella se muestra la última copia guardada en el dispositivo (solo lectura).
 */
@Injectable({ providedIn: 'root' })
export class WellnessService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);

  async me(): Promise<FitnessMe> {
    try {
      return await this.keep(this.http.get<FitnessMe>('/api/fitness/profile'));
    } catch (err) {
      const cached = isNetworkError(err)
        ? await this.offlineDb.get<FitnessMe>(CACHE_KEY)
        : undefined;
      if (cached) return { ...cached, offline: true };
      throw err;
    }
  }

  saveProfile(input: ProfileInput): Promise<FitnessMe> {
    return this.keep(this.http.put<FitnessMe>('/api/fitness/profile', input));
  }

  addMeasurement(input: MeasurementInput): Promise<FitnessMe> {
    return this.keep(this.http.post<FitnessMe>('/api/fitness/measurements', input));
  }

  updateMeasurement(id: string, input: Partial<MeasurementInput>): Promise<FitnessMe> {
    return this.keep(this.http.patch<FitnessMe>(`/api/fitness/measurements/${id}`, input));
  }

  deleteMeasurement(id: string): Promise<FitnessMe> {
    return this.keep(this.http.delete<FitnessMe>(`/api/fitness/measurements/${id}`));
  }

  async people(): Promise<SharedPerson[]> {
    return (await firstValueFrom(this.http.get<{ people: SharedPerson[] }>('/api/fitness/people')))
      .people;
  }

  person(id: string): Promise<PersonView> {
    return firstValueFrom(this.http.get<PersonView>(`/api/fitness/people/${id}`));
  }

  /** Toda respuesta con el perfil se guarda como la copia del dispositivo */
  private async keep(request: ReturnType<HttpClient['get']>): Promise<FitnessMe> {
    const me = (await firstValueFrom(request)) as FitnessMe;
    void this.offlineDb.set(CACHE_KEY, me);
    return me;
  }
}
