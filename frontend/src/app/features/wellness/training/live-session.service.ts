import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { completeAll, exerciseKey, fromRoutine, isStale, statusOf } from './session-logic';
import { SessionExercise, SessionsService, TrainingSession } from './sessions.service';
import type { PlanRoutine } from './training-calc';

/** La sesión en vivo: lo de la sesión más el estado de la pantalla (ejercicio actual, descanso, calentamiento) */
export interface LiveSession extends TrainingSession {
  current: number;
  /** Fin del descanso (ms) o null */
  restUntil: number | null;
  /** Duración del descanso en curso (s), para la barra */
  restTotal: number;
  /** Calentamiento sugerido: series marcadas */
  warmup: [boolean, boolean];
  /** Sugerir calentamiento (lo dice el plan) */
  warmupOn: boolean;
}

const KEY = 'training:live';
/** En la práctica del tutorial el descanso dura como mucho esto (s) */
const PRACTICE_REST_S = 10;

/**
 * Entrenamiento en curso. Vive en el dispositivo (sobrevive a recargar o cerrar la app) y se guarda en el
 * historial al terminar. Pasadas 6 horas se cierra sola como incompleta.
 * Durante la práctica de un tutorial la sesión real queda aparte (y en el dispositivo) y vuelve al salir.
 */
@Injectable({ providedIn: 'root' })
export class LiveSessionService {
  private readonly db = inject(OfflineDb);
  private readonly sessions = inject(SessionsService);
  private readonly practice = inject(PracticeMode);

  readonly session = signal<LiveSession | null>(null);
  readonly ready: Promise<void>;
  /** La sesión real mientras dura la práctica */
  private stashed: LiveSession | null = null;
  private practicing = false;

  constructor() {
    effect(() => {
      const on = this.practice.active();
      if (on === this.practicing) return;
      this.practicing = on;
      untracked(() => {
        if (on) this.stashed = this.session();
        this.session.set(on ? null : this.stashed);
        if (!on) this.stashed = null;
      });
    });
    this.ready = this.db.get<LiveSession>(KEY).then(async (saved) => {
      if (!saved) return;
      if (isStale(saved.startedAt)) {
        // Se quedó abierta: se guarda como incompleta con lo que se alcanzó a marcar
        await this.save(saved, 'partial');
        return;
      }
      this.session.set(saved);
    });
  }

  /** Empieza la rutina de un plan, con lo de la vez pasada cargado */
  async startRoutine(opts: {
    planId: string;
    routine: PlanRoutine;
    factor: number;
    date: string;
    warmup: boolean;
  }): Promise<void> {
    const keys = opts.routine.items.map((i) => `${i.source}:${i.exerciseId}`);
    const last = await this.sessions.last(keys);
    this.begin({
      planId: opts.planId,
      routineId: opts.routine.id,
      routineName: opts.routine.name,
      date: opts.date,
      factor: opts.factor,
      exercises: fromRoutine(opts.routine, opts.factor, last, () => crypto.randomUUID()),
      warmupOn: opts.warmup,
    });
  }

  /** Sesión libre: sin plan, los ejercicios se agregan sobre la marcha */
  startFree(date: string, name: string): void {
    this.begin({
      planId: null,
      routineId: null,
      routineName: name,
      date,
      factor: 1,
      exercises: [],
      warmupOn: false,
    });
  }

  private begin(
    s: Pick<
      LiveSession,
      'planId' | 'routineId' | 'routineName' | 'date' | 'factor' | 'exercises' | 'warmupOn'
    >,
  ): void {
    this.set({
      ...s,
      id: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      endedAt: null,
      status: 'partial',
      loggedLater: false,
      current: 0,
      restUntil: null,
      restTotal: 0,
      warmup: [false, false],
    });
  }

  update(fn: (s: LiveSession) => LiveSession): void {
    const s = this.session();
    if (s) this.set(fn(s));
  }

  updateExercise(id: string, fn: (e: SessionExercise) => SessionExercise): void {
    this.update((s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === id ? fn(e) : e)) }));
  }

  startRest(seconds: number): void {
    if (this.practice.active()) seconds = Math.min(seconds, PRACTICE_REST_S);
    if (seconds <= 0) return;
    this.update((s) => ({ ...s, restUntil: Date.now() + seconds * 1000, restTotal: seconds }));
  }

  addRest(seconds: number): void {
    this.update((s) =>
      s.restUntil
        ? { ...s, restUntil: s.restUntil + seconds * 1000, restTotal: s.restTotal + seconds }
        : s,
    );
  }

  stopRest(): void {
    this.update((s) => ({ ...s, restUntil: null, restTotal: 0 }));
  }

  /**
   * Terminar: save = como quedó (completa si se hizo todo); completeAll = las series que faltan quedan hechas.
   * Devuelve la sesión guardada y si quedó en la cola sin conexión.
   */
  async finish(
    mode: 'save' | 'completeAll',
  ): Promise<{ session: TrainingSession; offline: boolean } | null> {
    const s = this.session();
    if (!s) return null;
    return this.save(s, mode === 'completeAll' ? 'done' : null);
  }

  /** Descartar sin guardar nada */
  async discard(): Promise<void> {
    this.session.set(null);
    await this.db.delete(KEY);
  }

  /** Ejercicios que todavía no están en la sesión (para no repetir al agregar) */
  has(source: string, id: string): boolean {
    return !!this.session()?.exercises.some((e) => exerciseKey(e) === `${source}:${id}`);
  }

  private async save(s: LiveSession, force: 'done' | 'partial' | null) {
    const exercises = force === 'done' ? completeAll(s.exercises) : s.exercises;
    const session: TrainingSession = {
      id: s.id,
      planId: s.planId,
      routineId: s.routineId,
      routineName: s.routineName,
      date: s.date,
      startedAt: s.startedAt,
      endedAt: force === 'partial' && isStale(s.startedAt) ? null : new Date().toISOString(),
      status: force ?? statusOf(exercises),
      loggedLater: false,
      factor: s.factor,
      // Ejercicios sin series no se guardan
      exercises: exercises.filter((e) => e.sets.length),
    };
    const { offline } = await this.sessions.save(session);
    this.session.set(null);
    await this.db.delete(KEY);
    return { session, offline };
  }

  private set(s: LiveSession): void {
    this.session.set(s);
    void this.db.set(KEY, s);
  }
}
