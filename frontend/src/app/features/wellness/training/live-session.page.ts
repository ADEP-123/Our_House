import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmService } from '../../../shared/confirm.service';
import { openModal } from '../../../shared/modal';
import { ToastService } from '../../../shared/toast.service';
import { ExerciseFigureComponent } from '../exercises/exercise-figure.component';
import { defaultUnits, formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { ExerciseEntry, ExerciseIndexService } from './exercise-index.service';
import { ExercisePickerComponent } from './exercise-picker.component';
import { LiveSessionService } from './live-session.service';
import { RestTimerComponent } from './rest-timer.component';
import { SessionExerciseComponent } from './session-exercise.component';
import { exerciseKey, freeExercise, liveRecord, setsCount } from './session-logic';
import { LastTime, SessionExercise, SessionsService } from './sessions.service';
import { WARMUP, e1rm, warmupWeight, type RecordKind } from './training-calc';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

const SOUND_KEY = 'oh_training_sound';

/**
 * Entrenamiento en vivo: un ejercicio a la vez en grande (dibujo o fotos), sus series con lo de la vez pasada,
 * descanso automático al marcar cada serie, calentamiento sugerido y notas. La pantalla queda encendida.
 * Al terminar: guardar, guardar como incompleta o marcar todo como completado.
 * /bienestar/entrenamiento/sesion
 */
@Component({
  selector: 'oh-live-session-page',
  imports: [
    RouterLink,
    TPipe,
    ExerciseFigureComponent,
    SessionExerciseComponent,
    RestTimerComponent,
    ExercisePickerComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './live-session.page.html',
  styleUrls: ['./live-session.page.scss', './live-session-finish.scss'],
})
export class LiveSessionPage implements OnInit {
  protected readonly live = inject(LiveSessionService);
  private readonly sessions = inject(SessionsService);
  private readonly index = inject(ExerciseIndexService);
  private readonly wellness = inject(WellnessService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly i18n = inject(I18n);
  protected readonly locale = this.i18n.locale;

  private readonly picker = viewChild.required(ExercisePickerComponent);
  /** Opcional: al guardar, la sesión se cierra y la ventana deja de existir */
  private readonly finishDialog = viewChild<ElementRef<HTMLDialogElement>>('finishDialog');

  protected readonly loaded = signal(false);
  protected readonly units = signal<Units>(defaultUnits(this.i18n.locale()));
  protected readonly last = signal<LastTime>({});
  protected readonly notes = signal<Record<string, string>>({});
  protected readonly sound = signal(readSound());
  protected readonly busy = signal(false);
  /** Récord recién logrado (se muestra unos segundos) */
  protected readonly record = signal<{ title: string; text: string } | null>(null);
  private recordTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly now = signal(Date.now());

  protected readonly s = this.live.session;
  protected readonly current = computed(() => {
    const s = this.s();
    return s ? (s.exercises[Math.min(s.current, s.exercises.length - 1)] ?? null) : null;
  });
  protected readonly count = computed(() => setsCount(this.s()?.exercises ?? []));
  protected readonly pending = computed(() => this.count().total - this.count().done);
  protected readonly elapsed = computed(() => {
    const start = this.s()?.startedAt;
    if (!start) return '0:00';
    const sec = Math.max(0, Math.floor((this.now() - Date.parse(start)) / 1000));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const ss = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  });

  /** Calentamiento: en el primer ejercicio de fuerza, si el plan lo pide */
  protected readonly warmupText = computed(() => {
    const s = this.s();
    const c = this.current();
    if (!s?.warmupOn || !c || c.kind !== 'strength') return null;
    if (s.exercises.find((e) => e.kind === 'strength' && !e.targetSeconds)?.id !== c.id)
      return null;
    const w = c.sets[0]?.weightKg ?? null;
    return WARMUP.map((step) => {
      const kg = warmupWeight(w, step.pct);
      return kg
        ? this.i18n.t('wellness.training.session.warmupSetWith', {
            reps: step.reps,
            weight: `${formatNumber(weightIn(kg, this.units()), this.locale())} ${weightUnit(this.units())}`,
          })
        : this.i18n.t('wellness.training.session.warmupSet', { reps: step.reps, pct: step.pct });
    });
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.recordTimer);
    });
    keepScreenOn(destroy);
  }

  async ngOnInit(): Promise<void> {
    void this.index.load();
    await this.live.ready;
    this.loaded.set(true);
    const s = this.s();
    if (!s) return;
    const [me, last, notes] = await Promise.all([
      this.wellness.me().catch(() => null),
      this.sessions.last(s.exercises.map(exerciseKey), s.id),
      this.sessions.notes(),
    ]);
    if (me?.profile) this.units.set(me.profile.units);
    this.last.set(last);
    this.notes.set(notes);
  }

  // ---------- Navegación ----------

  protected entry(e: SessionExercise): ExerciseEntry | undefined {
    return this.index.find(e.source, e.exerciseId);
  }

  protected name(e: SessionExercise): string {
    return this.entry(e)?.name[this.locale()] ?? this.i18n.t('wellness.training.edit.deleted');
  }

  protected go(n: number): void {
    this.live.update((s) => ({ ...s, current: Math.max(0, Math.min(n, s.exercises.length - 1)) }));
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected allDone(e: SessionExercise): boolean {
    return e.sets.length > 0 && e.sets.every((x) => x.done);
  }

  // ---------- Series ----------

  protected changed(e: SessionExercise): void {
    this.live.updateExercise(e.id, () => e);
  }

  /** Serie hecha: arranca el descanso; si fue la última del ejercicio, pasa al siguiente. Celebra los récords. */
  protected setDone(e: SessionExercise, n: number): void {
    const s = this.s();
    if (!s) return;
    const fresh = s.exercises.find((x) => x.id === e.id);
    if (e.kind === 'strength') this.live.startRest(e.restS ?? 90);
    const kind = fresh ? liveRecord(fresh, n, this.last()[exerciseKey(fresh)]?.best) : null;
    if (fresh && kind) this.celebrate(fresh, n, kind);
    if (fresh && this.allDone(fresh)) {
      const i = s.exercises.findIndex((x) => x.id === e.id);
      const next = s.exercises.findIndex((x, n) => n > i && !this.allDone(x));
      if (next >= 0) this.go(next);
    }
  }

  private celebrate(e: SessionExercise, n: number, kind: RecordKind): void {
    const set = e.sets[n]!;
    const kg = kind === 'e1rm' ? e1rm(set.weightKg, set.reps)! : (set.weightKg ?? 0);
    const value =
      kind === 'reps'
        ? String(set.reps)
        : kind === 'seconds'
          ? `${set.seconds} s`
          : `${formatNumber(weightIn(kg, this.units()), this.locale(), 1)} ${weightUnit(this.units())}`;
    this.record.set({
      title: this.i18n.t('wellness.training.records.celebrate', { name: this.name(e) }),
      text: this.i18n.t(`wellness.training.records.${kind}`, { value }),
    });
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate([80, 60, 80]);
    clearTimeout(this.recordTimer);
    this.recordTimer = setTimeout(() => this.record.set(null), 5000);
  }

  protected toggleWarmup(n: 0 | 1): void {
    this.live.update((s) => {
      const w: [boolean, boolean] = [...s.warmup];
      w[n] = !w[n];
      return { ...s, warmup: w };
    });
  }

  protected noteOf(e: SessionExercise): string {
    return this.notes()[exerciseKey(e)] ?? '';
  }

  protected saveNote(e: SessionExercise, note: string): void {
    this.notes.update((n) => {
      const next = { ...n };
      if (note) next[exerciseKey(e)] = note;
      else delete next[exerciseKey(e)];
      return next;
    });
    void this.sessions.setNote(e.source, e.exerciseId, note);
  }

  protected toggleSound(): void {
    const on = !this.sound();
    this.sound.set(on);
    try {
      localStorage.setItem(SOUND_KEY, on ? '1' : '0');
    } catch {
      // Sin almacenamiento: solo por esta vez
    }
  }

  // ---------- Ejercicios ----------

  protected addExercise(): void {
    this.picker().open('gym');
  }

  protected async picked(entry: ExerciseEntry): Promise<void> {
    const key = `${entry.source}:${entry.id}`;
    const last = { ...this.last(), ...(await this.sessions.last([key])) };
    this.last.set(last);
    const ex = freeExercise(
      { source: entry.source, id: entry.id, cardio: entry.cardio },
      last,
      () => crypto.randomUUID(),
    );
    this.live.update((s) => ({
      ...s,
      exercises: [...s.exercises, ex],
      current: s.exercises.length,
    }));
  }

  protected async removeCurrent(): Promise<void> {
    const c = this.current();
    if (!c) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.training.session.removeTitle', { name: this.name(c) }),
      message: this.i18n.t('wellness.training.session.removeBody'),
      confirmLabel: this.i18n.t('wellness.training.edit.remove'),
      cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.live.update((s) => {
      const exercises = s.exercises.filter((e) => e.id !== c.id);
      return { ...s, exercises, current: Math.min(s.current, Math.max(0, exercises.length - 1)) };
    });
  }

  // ---------- Terminar ----------

  protected openFinish(): void {
    const d = this.finishDialog();
    if (d) openModal(d.nativeElement);
  }

  protected closeFinish(): void {
    this.finishDialog()?.nativeElement.close();
  }

  protected async finish(mode: 'save' | 'completeAll'): Promise<void> {
    this.busy.set(true);
    try {
      this.closeFinish();
      const res = await this.live.finish(mode);
      if (!res) return;
      this.toast.show(
        this.i18n.t(
          res.offline
            ? 'wellness.training.session.savedOffline'
            : 'wellness.training.session.saved',
        ),
      );
      // Ya quedó guardada: si la ficha no se puede abrir (sin conexión y sin copia de la pantalla), al resumen
      await this.router
        .navigate(['/bienestar/entrenamiento/historial', res.session.id])
        .catch(() => this.router.navigate(['/bienestar/entrenamiento']));
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async discard(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.training.session.discardTitle'),
      message: this.i18n.t('wellness.training.session.discardBody'),
      confirmLabel: this.i18n.t('wellness.training.session.discard'),
      cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.closeFinish();
    await this.live.discard();
    await this.router.navigate(['/bienestar/entrenamiento']);
  }
}

function readSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

/** Pantalla encendida mientras se entrena (se vuelve a pedir al regresar a la app) */
function keepScreenOn(destroy: DestroyRef): void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
  let lock: WakeLockSentinel | null = null;
  const request = async () => {
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Sin permiso (ahorro de batería, pestaña oculta): la pantalla se apaga como siempre
    }
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') void request();
  };
  void request();
  document.addEventListener('visibilitychange', onVisible);
  destroy.onDestroy(() => {
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release();
  });
}
