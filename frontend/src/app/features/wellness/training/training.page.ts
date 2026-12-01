import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { ExerciseFigureComponent } from '../exercises/exercise-figure.component';
import { Muscle } from '../exercises/muscles';
import { defaultUnits, formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { WellnessNavComponent } from '../wellness-nav.component';
import { ExerciseIndexService } from './exercise-index.service';
import { MinimumsDialogComponent } from './minimums-dialog.component';
import {
  WARMUP,
  WEEKDAYS,
  deloadSets,
  routineMinutes,
  warmupWeight,
  weeklyVolume,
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
    ExerciseFigureComponent,
    VolumePanelComponent,
    MinimumsDialogComponent,
  ],
  templateUrl: './training.page.html',
  styleUrls: ['./training.page.scss', './training-day.scss'],
})
export class TrainingPage implements OnInit {
  private readonly service = inject(TrainingService);
  private readonly wellness = inject(WellnessService);
  private readonly index = inject(ExerciseIndexService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly i18n = inject(I18n);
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

  protected readonly volume = computed(() => {
    const p = this.active();
    return p ? weeklyVolume(p, this.index.musclesOf) : {};
  });

  /** Rutina del día elegido (null = descanso) */
  protected readonly dayRoutine = computed(() => this.routineOf(this.active(), this.selected()));

  async ngOnInit(): Promise<void> {
    void this.index.load();
    await this.reload();
    this.selected.set(this.todayDay() ?? 1);
  }

  private async reload(): Promise<void> {
    try {
      const [view, me] = await Promise.all([
        this.service.list(),
        this.wellness.me().catch(() => null),
      ]);
      if (me?.profile) this.units.set(me.profile.units);
      this.plans.set(view.plans);
      this.minimums.set(view.minimums);
      this.today.set(view.today);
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
    return routineMinutes(r, !!this.active()?.warmup, this.deload());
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
    const sets = this.deload() ? deloadSets(i.sets ?? 0) : (i.sets ?? 0);
    parts.push(`${sets} × ${repsText(i)}`);
    if (i.weightKg) parts.push(this.weight(i.weightKg));
    parts.push(this.i18n.t('wellness.training.restLine', { time: restText(i.restS ?? 0) }));
    return parts.join(' · ');
  }

  protected warmupText(r: PlanRoutine): string | null {
    if (!this.active()?.warmup) return null;
    const first = r.items.find((i) => i.kind === 'strength');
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
