import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { hideNumbers } from '../numbers-mode';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { MUSCLES, Muscle } from '../exercises/muscles';
import { defaultUnits, formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { WellnessNavComponent } from '../wellness-nav.component';
import { ExerciseIndexService } from './exercise-index.service';
import { LiveSessionService } from './live-session.service';
import { doneVolume, setsCount } from './session-logic';
import { SessionsService, WeekView } from './sessions.service';
import { MinimumsDialogComponent } from './minimums-dialog.component';
import {
  RAMP,
  WARMUP,
  WEEKDAYS,
  rampWeek,
  routineMinutes,
  scaleSets,
  warmupWeight,
  weekFactor,
  weeklyVolume,
  volumeStatus,
  type PlanItem,
  type PlanRoutine,
  type Weekday,
} from './training-calc';
import {
  KM_PER_MI,
  isoWeekday,
  repsText,
  restText,
  shortDate,
  weekdayNames,
} from './training-format';
import { TrainingPlan, TrainingService } from './training.service';
import { VolumePanelComponent } from './volume-panel.component';
import { SharedPlansComponent } from './shared-plans.component';
import { CalendarRemindersComponent } from './calendar-reminders.component';
import { WellnessTour } from '../tutorial/wellness-tour';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { TutorialButtonComponent } from '../../tutorial/tutorial-button.component';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';
import { ExercisePreviewComponent } from './exercise-preview.component';
import { ExerciseThumbComponent } from './exercise-thumb.component';

/**
 * Entrenamiento: el plan activo (la semana, el detalle de cada día con calentamiento y descarga, el volumen
 * por grupo muscular) y los demás planes (activar, editar, duplicar, borrar).
 * /bienestar/entrenamiento
 */
@Component({
  selector: 'oh-training-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    ExerciseThumbComponent,
    ExercisePreviewComponent,
    VolumePanelComponent,
    MinimumsDialogComponent,
    SharedPlansComponent,
    CalendarRemindersComponent,
    TutorialButtonComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './training.page.html',
  styleUrls: ['./training.page.scss', './training-day.scss'],
})
export class TrainingPage implements OnInit {
  private readonly service = inject(TrainingService);
  private readonly tour = inject(WellnessTour);
  private readonly practice = inject(PracticeMode);
  private readonly wellness = inject(WellnessService);
  private readonly index = inject(ExerciseIndexService);
  private readonly sessions = inject(SessionsService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly live = inject(LiveSessionService);
  protected readonly i18n = inject(I18n);
  protected readonly plain = hideNumbers();
  protected readonly locale = this.i18n.locale;

  private readonly minimumsDialog = viewChild.required(MinimumsDialogComponent);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly offline = signal(false);
  protected readonly busy = signal(false);
  protected readonly plans = signal<TrainingPlan[]>([]);
  protected readonly minimums = signal<Record<Muscle, number>>({} as Record<Muscle, number>);
  protected readonly today = signal('');
  protected readonly units = signal<Units>(defaultUnits(this.i18n.locale()));
  /** Día elegido en la semana (por defecto hoy) */
  protected readonly selected = signal<Weekday>(1);

  protected readonly weekdays = WEEKDAYS;
  protected readonly active = computed(() => this.plans().find((p) => p.active) ?? null);
  protected readonly others = computed(() => this.plans().filter((p) => !p.active));
  protected readonly todayDay = computed(() =>
    this.today() ? (isoWeekday(this.today()) as Weekday) : null,
  );
  protected readonly shortDays = computed(() => weekdayNames(this.locale(), 'short'));
  protected readonly longDays = computed(() => weekdayNames(this.locale(), 'long'));
  protected readonly deload = computed(() => !!this.active()?.deloadUntil);
  /** Volumen de esta semana: descarga (50 %), recuperación (60 / 80 %) o completo */
  protected readonly factor = computed(() => {
    const p = this.active();
    return p && this.today() ? weekFactor(p, this.today()) : 1;
  });
  /** Semana de la recuperación (0 = primera) o null */
  protected readonly ramp = computed(() => {
    const p = this.active();
    return p && this.today() ? rampWeek(p.rampStart, this.today()) : null;
  });

  protected readonly volume = computed(() => {
    const p = this.active();
    return p ? weeklyVolume(p, this.index.musclesOf, this.factor()) : {};
  });

  // ---------- La semana real ----------

  /** Sesiones y series hechas de esta semana (lunes a domingo) */
  protected readonly week = signal<WeekView | null>(null);
  /** El panel de volumen muestra lo planeado o lo hecho esta semana */
  protected readonly volumeMode = signal<'planned' | 'done'>('planned');
  /** Días de esta semana con al menos un entrenamiento */
  protected readonly doneDays = computed(
    () => new Set((this.week()?.sessions ?? []).map((s) => isoWeekday(s.date))),
  );
  protected readonly doneVolume = computed(() =>
    doneVolume(this.week()?.sets ?? [], this.index.musclesOf),
  );
  protected readonly doneNote = computed(() =>
    this.i18n.t('wellness.training.weekReal.doneNote', {
      done: this.doneDays().size,
      planned: this.active() ? this.trainingDays(this.active()!) : 0,
    }),
  );

  /** Resumen de la semana: el domingo desde las 6 de la tarde (después, por notificación) */
  protected readonly weekSummary = computed(() => {
    const w = this.week();
    const p = this.active();
    if (!w || !p || this.todayDay() !== 7 || new Date().getHours() < 18) return null;
    const vol = this.doneVolume();
    const low = MUSCLES.filter((m) => volumeStatus(vol[m] ?? 0, this.minimums()[m] ?? 0) === 'low');
    return {
      done: this.doneDays().size,
      planned: this.trainingDays(p),
      sets: w.sessions.reduce((n, s) => n + s.setsDone, 0),
      kcal: w.sessions.reduce((n, s) => n + (s.kcal ?? 0), 0),
      low: low.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', '),
    };
  });

  /** Nota del panel de volumen cuando la semana no es completa */
  protected readonly volumeNote = computed(() => {
    if (this.deload()) return this.i18n.t('wellness.training.volume.deloadNote');
    if (this.ramp() !== null) {
      return this.i18n.t('wellness.training.volume.rampNote', {
        pct: Math.round(this.factor() * 100),
      });
    }
    return null;
  });

  protected rampText(): string {
    const week = this.ramp();
    const p = this.active();
    if (week === null || !p?.rampStart) return '';
    const end = new Date(`${p.rampStart}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + RAMP.length * 7);
    return this.i18n.t('wellness.training.ramp', {
      week: week + 1,
      weeks: RAMP.length,
      pct: Math.round(RAMP[week]! * 100),
      date: shortDate(end.toISOString().slice(0, 10), this.locale()),
    });
  }

  // ---------- Entrenar ----------

  /** Entrenamiento a medias: cuánto lleva y qué falta */
  protected readonly liveInfo = computed(() => {
    const s = this.live.session();
    if (!s) return null;
    const min = s.startedAt
      ? Math.max(1, Math.round((Date.now() - Date.parse(s.startedAt)) / 60_000))
      : 0;
    return {
      name: s.routineName || this.i18n.t('wellness.training.session.free'),
      min,
      ...setsCount(s.exercises),
    };
  });

  protected async start(r: PlanRoutine): Promise<void> {
    const p = this.active();
    if (!p || this.live.session()) return;
    this.busy.set(true);
    try {
      await this.live.startRoutine({
        planId: p.id,
        routine: r,
        factor: this.factor(),
        date: this.today(),
        warmup: p.warmup,
      });
      await this.router.navigate(['/bienestar/entrenamiento/sesion']);
    } finally {
      this.busy.set(false);
    }
  }

  protected async startFree(): Promise<void> {
    if (!this.live.session())
      this.live.startFree(this.today(), this.i18n.t('wellness.training.session.free'));
    await this.router.navigate(['/bienestar/entrenamiento/sesion']);
  }

  /** Desde el aviso del entrenamiento a medias: terminar así o marcar todo como completado */
  protected async finishLive(mode: 'save' | 'completeAll'): Promise<void> {
    this.busy.set(true);
    try {
      const res = await this.live.finish(mode);
      if (res) {
        this.toast.show(
          this.i18n.t(
            res.offline
              ? 'wellness.training.session.savedOffline'
              : 'wellness.training.session.saved',
          ),
        );
      }
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  /** Al copiar un plan del grupo, recargar la lista */
  protected copied(): Promise<void> {
    return this.reload();
  }

  /** Rutina del día elegido (null = descanso) */
  protected readonly dayRoutine = computed(() => this.routineOf(this.active(), this.selected()));

  constructor() {
    // Al entrar o salir de la práctica del tutorial: los datos de práctica o los reales (la primera carga es la de ngOnInit)
    let first = true;
    effect(() => {
      this.practice.revision();
      if (first) {
        first = false;
        return;
      }
      untracked(() => void this.reload(true));
    });
  }

  async ngOnInit(): Promise<void> {
    // La primera vez en Bienestar, la vuelta rápida; después, el tutorial de Entrenamiento
    this.tour.offer('wellness-training');
    void this.index.load();
    void this.live.ready;
    await this.reload(true);
    if (this.route.snapshot.queryParamMap.get('empezar')) await this.startFromNotice();
  }

  /** "Empezar rutina" desde el aviso: la de hoy, o seguir la que esté a medias */
  private async startFromNotice(): Promise<void> {
    await this.live.ready;
    if (this.live.session()) {
      await this.router.navigate(['/bienestar/entrenamiento/sesion']);
      return;
    }
    const day = this.todayDay();
    const routine = day ? this.routineOf(this.active(), day) : null;
    if (routine) await this.start(routine);
    else await this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** first: elegir hoy en la semana antes de mostrarla (después no se pisa lo que la persona tocó) */
  private async reload(first = false): Promise<void> {
    const revision = this.practice.revision();
    try {
      const [view, me, week] = await Promise.all([
        this.service.list(),
        this.wellness.me().catch(() => null),
        this.sessions.week(),
      ]);
      // Una respuesta que llega después de entrar o salir de la práctica ya no sirve
      if (revision !== this.practice.revision()) return;
      if (me && !this.practice.active()) this.tour.habits.set(me.habits);
      this.week.set(week);
      if (me?.profile) this.units.set(me.profile.units);
      this.plans.set(view.plans);
      this.minimums.set(view.minimums);
      this.today.set(view.today);
      if (first) this.selected.set(this.todayDay() ?? 1);
      this.offline.set(!!view.offline);
      this.error.set(null);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  protected routineOf(plan: TrainingPlan | null, day: Weekday): PlanRoutine | null {
    const id = plan?.days[day];
    return (id && plan?.routines.find((r) => r.id === id)) || null;
  }

  protected minutes(r: PlanRoutine): number {
    return routineMinutes(r, !!this.active()?.warmup, this.factor());
  }

  protected placeName(p: TrainingPlan): string {
    return this.i18n.t(`wellness.training.edit.${p.place}`);
  }

  protected trainingDays(p: TrainingPlan): number {
    return WEEKDAYS.filter((d) => p.days[d]).length;
  }

  // ---------- Detalle del día ----------

  protected entry(item: PlanItem) {
    return this.index.find(item.source, item.exerciseId);
  }

  protected itemLine(i: PlanItem): string {
    const parts: string[] = [];
    if (i.kind === 'cardio') {
      parts.push(this.i18n.t('wellness.training.cardioMinutes', { n: i.minutes ?? 0 }));
      if (i.distanceKm) {
        const imperial = this.units() === 'imperial';
        const v = imperial ? i.distanceKm / KM_PER_MI : i.distanceKm;
        parts.push(`${formatNumber(v, this.locale(), 1)} ${imperial ? 'mi' : 'km'}`);
      }
      return parts.join(' · ');
    }
    const sets = scaleSets(i.sets ?? 0, this.factor());
    parts.push(`${sets} × ${repsText(i)}`);
    if (i.weightKg) parts.push(this.weight(i.weightKg));
    parts.push(this.i18n.t('wellness.training.restLine', { time: restText(i.restS ?? 0) }));
    return parts.join(' · ');
  }

  protected warmupText(r: PlanRoutine): string | null {
    if (!this.active()?.warmup) return null;
    // El calentamiento va con el primero de repeticiones (no con uno por tiempo)
    const first = r.items.find((i) => i.kind === 'strength' && !i.seconds);
    if (!first) return null;
    const name =
      this.entry(first)?.name[this.locale()] ?? this.i18n.t('wellness.training.edit.deleted');
    const [a, b] = WARMUP;
    const w1 = warmupWeight(first.weightKg, a.pct);
    const w2 = warmupWeight(first.weightKg, b.pct);
    return w1 && w2
      ? this.i18n.t('wellness.training.warmupWith', {
          exercise: name,
          w1: this.weight(w1),
          w2: this.weight(w2),
        })
      : this.i18n.t('wellness.training.warmupWithout', { exercise: name });
  }

  private weight(kg: number): string {
    return `${formatNumber(weightIn(kg, this.units()), this.locale(), 1)} ${weightUnit(this.units())}`;
  }

  protected deloadDate(): string {
    const d = this.active()?.deloadUntil;
    return d ? shortDate(d, this.locale()) : '';
  }

  // ---------- Acciones ----------

  protected async run(action: () => Promise<unknown>, message?: string): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      await this.reload();
      if (message) this.toast.show(message);
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected activate(p: TrainingPlan): Promise<void> {
    return this.run(
      () => this.service.activate(p.id),
      this.i18n.t('wellness.training.activated', { name: p.name }),
    );
  }

  protected duplicate(p: TrainingPlan): Promise<void> {
    return this.run(
      () => this.service.duplicate(p.id),
      this.i18n.t('wellness.training.duplicated'),
    );
  }

  protected setDeload(on: boolean): Promise<void> {
    const p = this.active();
    if (!p) return Promise.resolve();
    return this.run(
      () => this.service.deload(p.id, on),
      this.i18n.t(on ? 'wellness.training.deload.started' : 'wellness.training.deload.ended'),
    );
  }

  protected async remove(p: TrainingPlan): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.training.deleteTitle', { name: p.name }),
      message: this.i18n.t('wellness.training.deleteBody'),
      confirmLabel: this.i18n.t('wellness.training.delete'),
      cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
      danger: true,
    });
    if (ok)
      await this.run(() => this.service.remove(p.id), this.i18n.t('wellness.training.deleted'));
  }

  protected openMinimums(): void {
    this.minimumsDialog().open(this.minimums());
  }
}
