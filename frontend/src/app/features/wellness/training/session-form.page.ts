import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { hideNumbers } from '../numbers-mode';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { defaultUnits, formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { ExerciseEntry, ExerciseIndexService } from './exercise-index.service';
import { EFFORT_KEY } from './effort';
import { ExercisePickerComponent } from './exercise-picker.component';
import { SessionExerciseComponent } from './session-exercise.component';
import { SessionInsightsComponent } from './session-insights.component';
import {
  completeAll,
  durationMin,
  exerciseKey,
  freeExercise,
  fromRoutine,
  setsCount,
  statusOf,
  volumeKg,
} from './session-logic';
import {
  LastTime,
  SessionExercise,
  SessionSet,
  SessionsService,
  TrainingSession,
} from './sessions.service';
import type { PlanRoutine } from './training-calc';
import { KM_PER_MI } from './training-format';
import { TrainingPlan, TrainingService } from './training.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

/**
 * Una sesión del historial (ver, editar, borrar) o una sesión pasada nueva: fecha, rutina del plan activo
 * (o libre) y las series, ya marcadas como hechas para desmarcar lo que no se hizo.
 * /bienestar/entrenamiento/historial/:sessionId y /bienestar/entrenamiento/registrar
 */
@Component({
  selector: 'oh-session-form-page',
  imports: [
    RouterLink,
    WellnessPracticeBannerComponent,
    TPipe,
    SessionExerciseComponent,
    ExercisePickerComponent,
    SessionInsightsComponent,
  ],
  templateUrl: './session-form.page.html',
  styleUrl: './session-form.page.scss',
})
export class SessionFormPage {
  /** Vacío: registrar una sesión pasada */
  readonly sessionId = input<string>('');

  private readonly sessions = inject(SessionsService);
  private readonly training = inject(TrainingService);
  private readonly wellness = inject(WellnessService);
  private readonly index = inject(ExerciseIndexService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly i18n = inject(I18n);
  /** Modo sin números: sin las calorías de la sesión */
  private readonly plain = hideNumbers();
  protected readonly locale = this.i18n.locale;
  private readonly picker = viewChild.required(ExercisePickerComponent);

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly editing = signal(false);
  protected readonly units = signal<Units>(defaultUnits(this.i18n.locale()));
  protected readonly session = signal<TrainingSession | null>(null);
  protected readonly last = signal<LastTime>({});
  protected readonly plan = signal<TrainingPlan | null>(null);
  protected readonly today = signal('');
  protected readonly routineChoice = signal('');

  protected readonly isNew = computed(() => !this.sessionId());
  protected readonly count = computed(() => setsCount(this.session()?.exercises ?? []));
  protected readonly summary = computed(() => {
    const s = this.session();
    if (!s) return '';
    const parts = [this.i18n.t('wellness.training.session.progress', this.count())];
    const v = volumeKg(s.exercises);
    if (v)
      parts.push(
        `${formatNumber(weightIn(v, this.units()), this.locale(), 0)} ${weightUnit(this.units())}`,
      );
    const min = durationMin(s);
    if (min) parts.push(this.i18n.t('wellness.training.history.duration', { n: min }));
    if (s.kcal && !this.plain()) parts.push(this.i18n.t('wellness.training.history.kcal', { n: s.kcal }));
    return parts.join(' · ');
  });
  protected readonly recordSets = computed(
    () => new Set((this.session()?.records ?? []).map((r) => r.setId)),
  );

  constructor() {
    effect(() => {
      const id = this.sessionId();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    void this.index.load();
    try {
      const me = await this.wellness.me().catch(() => null);
      if (me?.profile) this.units.set(me.profile.units);
      if (id) {
        this.session.set(await this.sessions.get(id));
      } else {
        const list = await this.training.list();
        this.today.set(list.today);
        this.plan.set(list.plans.find((p) => p.active) ?? null);
        this.editing.set(true);
        this.session.set({
          id: crypto.randomUUID(),
          planId: null,
          routineId: null,
          routineName: null,
          date: list.today,
          startedAt: null,
          endedAt: null,
          status: 'done',
          loggedLater: true,
          factor: 1,
          exercises: [],
        });
      }
    } catch (err) {
      this.loadError.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- Formulario ----------

  /** Elegir la rutina (sesión pasada): sus ejercicios con lo de la vez pasada, todo marcado como hecho */
  protected async chooseRoutine(id: string): Promise<void> {
    this.routineChoice.set(id);
    const plan = this.plan();
    const routine = plan?.routines.find((r) => r.id === id) ?? null;
    if (!routine) {
      this.patch({ planId: null, routineId: null, routineName: null, exercises: [] });
      return;
    }
    const last = await this.sessions.last(routine.items.map((i) => `${i.source}:${i.exerciseId}`));
    this.last.set(last);
    this.patch({
      planId: plan!.id,
      routineId: routine.id,
      routineName: routine.name,
      exercises: completeAll(fromRoutine(routine, 1, last, () => crypto.randomUUID())),
    });
  }

  protected routines(): PlanRoutine[] {
    return this.plan()?.routines ?? [];
  }

  protected patch(p: Partial<TrainingSession>): void {
    const s = this.session();
    if (s) this.session.set({ ...s, ...p });
  }

  protected changed(e: SessionExercise): void {
    const s = this.session();
    if (s) this.session.set({ ...s, exercises: s.exercises.map((x) => (x.id === e.id ? e : x)) });
  }

  protected removeExercise(id: string): void {
    const s = this.session();
    if (s) this.session.set({ ...s, exercises: s.exercises.filter((x) => x.id !== id) });
  }

  protected addExercise(): void {
    this.picker().open('gym');
  }

  protected async picked(entry: ExerciseEntry): Promise<void> {
    const last = {
      ...this.last(),
      ...(await this.sessions.last([`${entry.source}:${entry.id}`], this.session()?.id)),
    };
    this.last.set(last);
    const ex = freeExercise(
      { source: entry.source, id: entry.id, cardio: entry.cardio },
      last,
      () => crypto.randomUUID(),
    );
    const s = this.session();
    if (s)
      this.session.set({
        ...s,
        exercises: [...s.exercises, this.isNew() ? completeAll([ex])[0]! : ex],
      });
  }

  protected async startEdit(): Promise<void> {
    const s = this.session();
    if (!s) return;
    this.last.set(await this.sessions.last(s.exercises.map(exerciseKey), s.id));
    this.editing.set(true);
  }

  protected async cancel(): Promise<void> {
    if (this.isNew()) {
      await this.router.navigate(['/bienestar/entrenamiento/historial']);
      return;
    }
    this.editing.set(false);
    this.session.set(await this.sessions.get(this.sessionId()));
  }

  protected async save(): Promise<void> {
    const s = this.session();
    if (!s) return;
    if (!s.exercises.length) {
      this.error.set(this.i18n.t('wellness.training.history.needExercise'));
      return;
    }
    if (this.today() && s.date > this.today()) {
      this.error.set(this.i18n.error('TRAINING_DATE_FUTURE'));
      return;
    }
    const session = {
      ...s,
      status: statusOf(s.exercises),
      exercises: s.exercises.filter((e) => e.sets.length),
    };
    this.busy.set(true);
    this.error.set(null);
    try {
      const { offline } = await this.sessions.save(session);
      this.session.set(session);
      this.editing.set(false);
      this.toast.show(
        this.i18n.t(
          offline ? 'wellness.training.session.savedOffline' : 'wellness.training.session.saved',
        ),
      );
      if (this.isNew())
        await this.router.navigate(['/bienestar/entrenamiento/historial', session.id], {
          replaceUrl: true,
        });
    } catch (err) {
      const e = toApiError(err);
      this.error.set(
        e.code === 'VALIDATION'
          ? this.i18n.error(Object.values(e.fields)[0])
          : this.i18n.error(e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.training.history.deleteTitle'),
      message: this.i18n.t('wellness.training.history.deleteBody'),
      confirmLabel: this.i18n.t('wellness.training.delete'),
      cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      await this.sessions.remove(this.sessionId());
      this.toast.show(this.i18n.t('wellness.training.history.deleted'));
      await this.router.navigate(['/bienestar/entrenamiento/historial']);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  // ---------- Vista ----------

  protected entry(e: SessionExercise): ExerciseEntry | undefined {
    return this.index.find(e.source, e.exerciseId);
  }

  protected name(e: SessionExercise): string {
    return this.entry(e)?.name[this.locale()] ?? this.i18n.t('wellness.training.edit.deleted');
  }

  protected longDate(date: string): string {
    const text = new Date(`${date}T12:00:00Z`).toLocaleDateString(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  protected setLine(e: SessionExercise, s: SessionSet): string {
    if (e.kind === 'cardio') {
      const imperial = this.units() === 'imperial';
      const d = s.distanceKm
        ? ` · ${formatNumber(imperial ? s.distanceKm / KM_PER_MI : s.distanceKm, this.locale(), 1)} ${imperial ? 'mi' : 'km'}`
        : '';
      return `${s.minutes ?? 0} min${d}`;
    }
    const w = s.weightKg
      ? `${formatNumber(weightIn(s.weightKg, this.units()), this.locale(), 1)} ${weightUnit(this.units())} × `
      : '';
    const effort = s.effort
      ? ` · ${this.i18n.t(`wellness.training.session.efforts.${EFFORT_KEY[s.effort]}`)}`
      : '';
    const amount = s.seconds !== null ? `${s.seconds} s` : `${s.reps ?? 0}`;
    return `${w}${amount}${effort}`;
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
