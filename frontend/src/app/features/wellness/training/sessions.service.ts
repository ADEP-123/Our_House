import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import { OfflineQueue } from '../../../core/offline/offline-queue';
import { setsCount, volumeKg } from './session-logic';
import type { Best, ExerciseSource, RecordKind } from './training-calc';

export interface SessionSet {
  id: string;
  done: boolean;
  weightKg: number | null;
  reps: number | null;
  /** Por tiempo: lo que se aguantó */
  seconds: number | null;
  /** 1 fácil, 2 justo, 3 al límite */
  effort: 1 | 2 | 3 | null;
  minutes: number | null;
  distanceKm: number | null;
}

export interface SessionExercise {
  id: string;
  kind: 'strength' | 'cardio';
  source: ExerciseSource;
  exerciseId: string;
  planItemId: string | null;
  targetSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  /** Por tiempo: segundos por serie planeados */
  targetSeconds: number | null;
  restS: number | null;
  sets: SessionSet[];
}

export interface TrainingSession {
  id: string;
  planId: string | null;
  routineId: string | null;
  routineName: string | null;
  date: string;
  startedAt: string | null;
  endedAt: string | null;
  status: 'done' | 'partial';
  loggedLater: boolean;
  factor: number;
  exercises: SessionExercise[];
  /** Del servidor: calorías estimadas (null sin peso en el perfil) y récords de la sesión */
  kcal?: number | null;
  records?: SessionRecord[];
}

/** Serie que superó las mejores marcas de las sesiones anteriores */
export interface SessionRecord {
  /** Id del ejercicio dentro de la sesión */
  exerciseId: string;
  setId: string;
  kind: RecordKind;
  value: number;
}

/** La semana de hoy (lunes a domingo): sesiones y series hechas de fuerza por ejercicio */
export interface WeekView {
  today: string;
  from: string;
  to: string;
  sessions: SessionSummary[];
  sets: { source: ExerciseSource; exerciseId: string; sets: number }[];
}

export interface SessionSummary extends Omit<TrainingSession, 'exercises'> {
  /** Guardada en el dispositivo, todavía sin enviar */
  pending?: boolean;
  exercises: number;
  setsDone: number;
  setsTotal: number;
  volumeKg: number;
  cardioMinutes: number;
}

export interface SessionsView {
  today: string;
  from: string;
  to: string;
  sessions: SessionSummary[];
}

/** Lo que hice la última vez en cada ejercicio ("drawn:squat" → series hechas) */
export type LastTime = Record<string, { date: string; sets: SessionSet[]; best?: Best | null }>;

const LIST_KEY = 'training:sessions';
const NOTES_KEY = 'training:notes';
const LAST_KEY = 'training:last';
/** Sesiones guardadas sin conexión (para verlas en el historial mientras se envían) */
const PENDING_KEY = 'training:pending';

/**
 * Sesiones de entrenamiento. Guardar, borrar y las notas por ejercicio pasan por la cola sin conexión:
 * sin red quedan en el dispositivo y se envían al volver (los ids los genera el dispositivo).
 */
@Injectable({ providedIn: 'root' })
export class SessionsService {
  private readonly http = inject(HttpClient);
  private readonly db = inject(OfflineDb);
  readonly queue = new OfflineQueue('training:queue', 'training');

  async list(): Promise<SessionsView> {
    const view = await this.queue.read(LIST_KEY, () =>
      firstValueFrom(this.http.get<SessionsView>('/api/training/sessions')),
    );
    const pending = (await this.db.get<Record<string, TrainingSession>>(PENDING_KEY)) ?? {};
    const ids = new Set(view.sessions.map((s) => s.id));
    // Las que ya llegaron al servidor dejan de estar pendientes
    const still = Object.fromEntries(Object.entries(pending).filter(([id]) => !ids.has(id)));
    if (Object.keys(still).length !== Object.keys(pending).length)
      await this.db.set(PENDING_KEY, still);
    const extra = Object.values(still).map((s) => toSummary(s));
    const merged = [...extra, ...view.sessions.filter((s) => !still[s.id])];
    merged.sort(
      (a, b) =>
        b.date.localeCompare(a.date) || (b.startedAt ?? '').localeCompare(a.startedAt ?? ''),
    );
    return { ...view, sessions: merged };
  }

  async get(id: string): Promise<TrainingSession> {
    const pending = (await this.db.get<Record<string, TrainingSession>>(PENDING_KEY))?.[id];
    if (pending) return pending;
    return this.queue.read(
      `training:session:${id}`,
      async () =>
        (
          await firstValueFrom(
            this.http.get<{ session: TrainingSession }>(`/api/training/sessions/${id}`),
          )
        ).session,
    );
  }

  /** Guarda la sesión completa; sin conexión queda en la cola (y en la copia del historial) */
  save(s: TrainingSession): Promise<{ offline: boolean }> {
    // kcal y records los calcula el servidor
    const { id, kcal: _kcal, records: _records, ...body } = s;
    return this.queue.mutate<{ offline: boolean }>(
      { method: 'PUT', url: `/api/training/sessions/${id}`, body },
      async () => {
        const pending = (await this.db.get<Record<string, TrainingSession>>(PENDING_KEY)) ?? {};
        await this.db.set(PENDING_KEY, { ...pending, [id]: s });
        return { offline: true };
      },
      async () => ({ offline: false }),
    );
  }

  remove(id: string): Promise<{ offline: boolean }> {
    return this.queue.mutate<{ offline: boolean }>(
      { method: 'DELETE', url: `/api/training/sessions/${id}` },
      async () => ({ offline: true }),
      async () => ({ offline: false }),
    );
  }

  /** La semana de hoy (sin red, la última copia; null si nunca se cargó) */
  async week(): Promise<WeekView | null> {
    try {
      return await this.queue.read('training:week', () =>
        firstValueFrom(this.http.get<WeekView>('/api/training/week')),
      );
    } catch {
      return null;
    }
  }

  /** La última vez de cada ejercicio (sin red, la última copia) */
  async last(keys: string[], except: string | null = null): Promise<LastTime> {
    if (!keys.length) return {};
    const params = new URLSearchParams({ exercises: keys.join(',') });
    if (except) params.set('except', except);
    try {
      return await this.queue.read(
        `${LAST_KEY}:${keys.join(',')}`,
        async () =>
          (await firstValueFrom(this.http.get<{ last: LastTime }>(`/api/training/last?${params}`)))
            .last,
      );
    } catch {
      return {};
    }
  }

  async notes(): Promise<Record<string, string>> {
    try {
      return await this.queue.read(
        NOTES_KEY,
        async () =>
          (
            await firstValueFrom(
              this.http.get<{ notes: Record<string, string> }>('/api/training/notes'),
            )
          ).notes,
      );
    } catch {
      return {};
    }
  }

  setNote(source: ExerciseSource, exerciseId: string, note: string): Promise<unknown> {
    return this.queue.mutate(
      { method: 'PUT', url: '/api/training/notes', body: { source, exerciseId, note } },
      async () => null,
      async () => null,
    );
  }
}

function toSummary(s: TrainingSession): SessionSummary {
  const { exercises, ...rest } = s;
  const count = setsCount(exercises);
  return {
    ...rest,
    pending: true,
    exercises: exercises.length,
    setsDone: count.done,
    setsTotal: count.total,
    volumeKg: Math.round(volumeKg(exercises) * 10) / 10,
    cardioMinutes: exercises
      .filter((e) => e.kind === 'cardio')
      .flatMap((e) => e.sets)
      .filter((x) => x.done)
      .reduce((sum, x) => sum + (x.minutes ?? 0), 0),
  };
}
