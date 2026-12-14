import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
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
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { Muscle } from '../exercises/muscles';
import { defaultUnits, toKg, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { ExerciseEntry, ExerciseIndexService } from './exercise-index.service';
import { ExercisePickerComponent } from './exercise-picker.component';
import { MinimumsDialogComponent } from './minimums-dialog.component';
import {
  DEFAULT_REST_S,
  WARMUP,
  WEEKDAYS,
  defaultMinimum,
  routineMinutes,
  warmupWeight,
  weeklyVolume,
  type PlanItem,
  type PlanRoutine,
  type Place,
  type Weekday,
} from './training-calc';
import { TrainingService } from './training.service';
import { VolumePanelComponent } from './volume-panel.component';
import { KM_PER_MI, weekdayNames } from './training-format';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';
import { ExercisePreviewComponent } from './exercise-preview.component';
import { ExerciseThumbComponent } from './exercise-thumb.component';

const MAX_ROUTINES = 7;
const MAX_ITEMS = 20;
const LETTERS = 'ABCDEFG';

type Pending =
  { kind: 'add'; routineId: string } | { kind: 'swap'; routineId: string; itemId: string };

/**
 * Crear o editar un plan: nombre, lugar (casa o gimnasio), calentamiento, rutinas con sus ejercicios
 * (arrastrar para ordenar, series × repeticiones, peso, descanso o minutos de cardio), qué rutina va cada día
 * y, al lado, el volumen semanal por grupo que se actualiza mientras se edita.
 * /bienestar/entrenamiento/nuevo y /bienestar/entrenamiento/plan/:planId
 */
@Component({
  selector: 'oh-plan-edit-page',
  imports: [
    RouterLink,
    WellnessPracticeBannerComponent,
    TPipe,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    ExerciseThumbComponent,
    ExercisePreviewComponent,
    ExercisePickerComponent,
    MinimumsDialogComponent,
    VolumePanelComponent,
  ],
  templateUrl: './plan-edit.page.html',
  styleUrls: ['./plan-edit.page.scss', './plan-edit-items.scss'],
})
export class PlanEditPage {
  /** Vacío al crear */
  readonly planId = input<string>('');

  private readonly service = inject(TrainingService);
  private readonly wellness = inject(WellnessService);
  private readonly index = inject(ExerciseIndexService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly i18n = inject(I18n);
  protected readonly locale = this.i18n.locale;

  private readonly picker = viewChild.required(ExercisePickerComponent);
  private readonly minimumsDialog = viewChild.required(MinimumsDialogComponent);

  protected readonly weekdays = WEEKDAYS;
  protected readonly maxRoutines = MAX_ROUTINES;
  protected readonly maxItems = MAX_ITEMS;
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  /** Ejercicios con "+ Rango" abierto aunque aún no tengan "hasta" */
  private readonly rangeOpen = signal(new Set<string>());
  protected readonly units = signal<Units>(defaultUnits(this.i18n.locale()));
  protected readonly minimums = signal<Record<Muscle, number>>({} as Record<Muscle, number>);

  protected readonly name = signal('');
  protected readonly place = signal<Place>('gym');
  protected readonly warmup = signal(true);
  protected readonly shared = signal(false);
  protected readonly routines = signal<PlanRoutine[]>([]);
  protected readonly days = signal<Record<Weekday, string | null>>(emptyDays());
  protected readonly openId = signal<string | null>(null);
  private pending: Pending | null = null;

  protected readonly editing = computed(() => !!this.planId());
  protected readonly dayNames = computed(() => weekdayNames(this.locale(), 'long'));
  protected readonly shortDays = computed(() => weekdayNames(this.locale(), 'short'));
  protected readonly volume = computed(() =>
    weeklyVolume({ routines: this.routines(), days: this.days() }, this.index.musclesOf),
  );

  constructor() {
    effect(() => {
      const id = this.planId();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    void this.index.load();
    try {
      const [list, me] = await Promise.all([
        this.service.list(),
        this.wellness.me().catch(() => null),
      ]);
      if (me?.profile) this.units.set(me.profile.units);
      this.minimums.set(list.minimums);
      if (list.offline) {
        this.loadError.set(this.i18n.t('wellness.training.offlineEdit'));
        return;
      }
      if (id) {
        const plan = list.plans.find((p) => p.id === id);
        if (!plan) {
          this.loadError.set(this.i18n.error('TRAINING_PLAN_NOT_FOUND'));
          return;
        }
        this.name.set(plan.name);
        this.place.set(plan.place);
        this.warmup.set(plan.warmup);
        this.shared.set(plan.shared);
        this.routines.set(plan.routines);
        this.days.set({ ...plan.days });
        this.openId.set(plan.routines[0]?.id ?? null);
      } else {
        const first = newRoutine(this.routineName(0));
        this.routines.set([first]);
        this.openId.set(first.id);
      }
    } catch (err) {
      this.loadError.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- Rutinas ----------

  private routineName(n: number): string {
    return this.i18n.t('wellness.training.edit.routineDefault', {
      letter: LETTERS[n] ?? String(n + 1),
    });
  }

  protected addRoutine(): void {
    if (this.routines().length >= MAX_ROUTINES) return;
    const r = newRoutine(this.routineName(this.routines().length));
    this.routines.update((list) => [...list, r]);
    this.openId.set(r.id);
  }

  protected renameRoutine(id: string, name: string): void {
    this.routines.update((list) => list.map((r) => (r.id === id ? { ...r, name } : r)));
  }

  protected async removeRoutine(r: PlanRoutine): Promise<void> {
    if (r.items.length) {
      const ok = await this.confirm.ask({
        title: this.i18n.t('wellness.training.edit.removeRoutineTitle', { name: r.name }),
        message: this.i18n.t('wellness.training.edit.removeRoutineBody'),
        confirmLabel: this.i18n.t('wellness.training.edit.removeRoutine'),
        cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
        danger: true,
      });
      if (!ok) return;
    }
    this.routines.update((list) => list.filter((x) => x.id !== r.id));
    this.days.update((d) => mapDays(d, (v) => (v === r.id ? null : v)));
  }

  protected toggle(id: string): void {
    this.openId.set(this.openId() === id ? null : id);
  }

  /** Días a los que va la rutina ("Lun, Jue") */
  protected daysOf(id: string): string {
    const short = this.shortDays();
    return WEEKDAYS.filter((d) => this.days()[d] === id)
      .map((d) => short[d - 1])
      .join(', ');
  }

  protected minutes(r: PlanRoutine): number {
    return routineMinutes(r, this.warmup());
  }

  protected setDay(day: Weekday, routineId: string): void {
    this.days.update((d) => ({ ...d, [day]: routineId || null }));
  }

  // ---------- Ejercicios ----------

  protected entry(item: PlanItem): ExerciseEntry | undefined {
    return this.index.find(item.source, item.exerciseId);
  }

  protected addExercise(routineId: string): void {
    this.pending = { kind: 'add', routineId };
    this.picker().open(this.place());
  }

  protected swap(routineId: string, item: PlanItem): void {
    const target = this.entry(item);
    if (!target) return;
    this.pending = { kind: 'swap', routineId, itemId: item.id };
    this.picker().open(this.place(), target);
  }

  protected picked(e: ExerciseEntry): void {
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    if (p.kind === 'add') {
      const item: PlanItem = e.cardio
        ? { ...blankItem(e), kind: 'cardio', minutes: 20 }
        : { ...blankItem(e), sets: 3, repsMin: 10, restS: DEFAULT_REST_S };
      this.updateRoutine(p.routineId, (r) => ({ ...r, items: [...r.items, item] }));
      return;
    }
    this.updateItem(p.routineId, p.itemId, (i) => {
      const before = this.entry(i);
      const sameGear = before && before.equipment.join() === e.equipment.join();
      // Con otro equipo el peso ya no sirve
      return { ...i, source: e.source, exerciseId: e.id, weightKg: sameGear ? i.weightKg : null };
    });
  }

  protected removeItem(routineId: string, itemId: string): void {
    this.updateRoutine(routineId, (r) => ({ ...r, items: r.items.filter((i) => i.id !== itemId) }));
  }

  protected move(routineId: string, from: number, to: number): void {
    this.updateRoutine(routineId, (r) => {
      if (to < 0 || to >= r.items.length) return r;
      const items = [...r.items];
      moveItemInArray(items, from, to);
      return { ...r, items };
    });
  }

  protected drop(routineId: string, event: CdkDragDrop<PlanItem[]>): void {
    this.move(routineId, event.previousIndex, event.currentIndex);
  }

  protected setNumber(
    routineId: string,
    itemId: string,
    field: 'sets' | 'repsMin' | 'repsMax' | 'seconds' | 'restS' | 'minutes',
    raw: string,
  ): void {
    let n = raw.trim() === '' ? null : Math.round(Number(raw));
    // Vacío o inválido queda en 0 (no en null): seconds en null volvería a "Repeticiones"
    if (field === 'seconds' && (n === null || Number.isNaN(n))) n = 0;
    this.updateItem(routineId, itemId, (i) => ({
      ...i,
      [field]: n === null || Number.isNaN(n) ? null : n,
    }));
  }

  /** Repeticiones (10) o tiempo (30 s por serie) */
  protected setMeasure(routineId: string, itemId: string, measure: 'reps' | 'time'): void {
    this.updateItem(routineId, itemId, (i) => {
      if ((measure === 'time') === (i.seconds !== null)) return i;
      return measure === 'time'
        ? { ...i, seconds: 30, repsMin: null, repsMax: null }
        : { ...i, seconds: null, repsMin: 10, repsMax: null };
    });
  }

  protected hasRange(item: PlanItem): boolean {
    return item.repsMax !== null || this.rangeOpen().has(item.id);
  }

  protected openRange(itemId: string): void {
    this.rangeOpen.update((s) => new Set(s).add(itemId));
  }

  protected removeRange(routineId: string, itemId: string): void {
    this.rangeOpen.update((s) => {
      const next = new Set(s);
      next.delete(itemId);
      return next;
    });
    this.updateItem(routineId, itemId, (i) => ({ ...i, repsMax: null }));
  }

  protected setWeight(routineId: string, itemId: string, raw: string): void {
    const v = Number(raw.replace(',', '.'));
    this.updateItem(routineId, itemId, (i) => ({
      ...i,
      weightKg: raw.trim() && v > 0 ? toKg(v, this.units()) : null,
    }));
  }

  protected setDistance(routineId: string, itemId: string, raw: string): void {
    const v = Number(raw.replace(',', '.'));
    const km = this.units() === 'imperial' ? v * KM_PER_MI : v;
    this.updateItem(routineId, itemId, (i) => ({
      ...i,
      distanceKm: raw.trim() && v > 0 ? Math.round(km * 100) / 100 : null,
    }));
  }

  protected weightValue(i: PlanItem): string {
    return i.weightKg ? String(weightIn(i.weightKg, this.units())) : '';
  }

  protected distanceValue(i: PlanItem): string {
    if (!i.distanceKm) return '';
    const v = this.units() === 'imperial' ? i.distanceKm / KM_PER_MI : i.distanceKm;
    return String(Math.round(v * 10) / 10);
  }

  protected weightUnit(): string {
    return weightUnit(this.units());
  }

  protected distanceUnit(): string {
    return this.units() === 'imperial' ? 'mi' : 'km';
  }

  /** Calentamiento sugerido: el primer ejercicio de fuerza de la rutina */
  protected warmupText(r: PlanRoutine): string | null {
    if (!this.warmup()) return null;
    // El calentamiento va con el primero de repeticiones (no con uno por tiempo)
    const first = r.items.find((i) => i.kind === 'strength' && !i.seconds);
    if (!first) return null;
    const name =
      this.entry(first)?.name[this.locale()] ?? this.i18n.t('wellness.training.edit.deleted');
    const [a, b] = WARMUP;
    const w1 = warmupWeight(first.weightKg, a.pct);
    const w2 = warmupWeight(first.weightKg, b.pct);
    if (w1 && w2) {
      const u = this.weightUnit();
      return this.i18n.t('wellness.training.warmupWith', {
        exercise: name,
        w1: `${weightIn(w1, this.units())} ${u}`,
        w2: `${weightIn(w2, this.units())} ${u}`,
      });
    }
    return this.i18n.t('wellness.training.warmupWithout', { exercise: name });
  }

  protected musclesOf(e: ExerciseEntry): string {
    return e.primary.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', ');
  }

  private updateRoutine(id: string, fn: (r: PlanRoutine) => PlanRoutine): void {
    this.routines.update((list) => list.map((r) => (r.id === id ? fn(r) : r)));
  }

  private updateItem(routineId: string, itemId: string, fn: (i: PlanItem) => PlanItem): void {
    this.updateRoutine(routineId, (r) => ({
      ...r,
      items: r.items.map((i) => (i.id === itemId ? fn(i) : i)),
    }));
  }

  // ---------- Guardar ----------

  protected fieldError(path: string): string | null {
    const code = this.fieldErrors()[path];
    return code ? this.i18n.error(code) : null;
  }

  protected hasErrorsIn(ri: number): boolean {
    return Object.keys(this.fieldErrors()).some((k) => k.startsWith(`routines.${ri}.`));
  }

  protected openMinimums(): void {
    this.minimumsDialog().open(this.minimums());
  }

  protected defaultMinimum(m: Muscle): number {
    return defaultMinimum(m);
  }

  protected async save(): Promise<void> {
    const missing: Record<string, string> = {};
    if (!this.name().trim()) missing['name'] = 'TRAINING_NAME_REQUIRED';
    this.routines().forEach((r, ri) => {
      if (!r.name.trim()) missing[`routines.${ri}.name`] = 'TRAINING_ROUTINE_NAME_REQUIRED';
      r.items.forEach((i, ii) => {
        const at = `routines.${ri}.items.${ii}`;
        if (i.kind === 'strength') {
          if (!i.sets || i.sets < 1 || i.sets > 20) missing[`${at}.sets`] = 'TRAINING_SETS_INVALID';
          if (i.seconds !== null) {
            if (i.seconds < 1 || i.seconds > 3600)
              missing[`${at}.seconds`] = 'TRAINING_SECONDS_INVALID';
          } else if (!i.repsMin || i.repsMin < 1 || i.repsMin > 100)
            missing[`${at}.repsMin`] = 'TRAINING_REPS_INVALID';
          if (i.repsMax !== null && i.repsMin && i.repsMax <= i.repsMin)
            missing[`${at}.repsMax`] = 'TRAINING_REPS_RANGE';
        } else if (!i.minutes || i.minutes < 1 || i.minutes > 600) {
          missing[`${at}.minutes`] = 'TRAINING_MINUTES_INVALID';
        }
      });
    });
    if (Object.keys(missing).length) {
      this.showErrors(missing);
      return;
    }
    const input = {
      name: this.name().trim(),
      place: this.place(),
      warmup: this.warmup(),
      shared: this.shared(),
      routines: this.routines().map((r) => ({ ...r, name: r.name.trim() })),
      days: this.days(),
    };
    this.busy.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      if (this.editing()) await this.service.update(this.planId(), input);
      else await this.service.create({ ...input, id: crypto.randomUUID() });
      this.toast.show(this.i18n.t('wellness.training.saved'));
      await this.router.navigate(['/bienestar/entrenamiento']);
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'VALIDATION') this.showErrors(e.fields);
      else this.error.set(this.i18n.error(e.code));
    } finally {
      this.busy.set(false);
    }
  }

  /** Marca los campos y abre la primera rutina con errores */
  private showErrors(fields: Record<string, string>): void {
    this.fieldErrors.set(fields);
    // Junto a Guardar, por si el campo marcado quedó fuera de la vista
    this.error.set(this.i18n.t('wellness.training.edit.checkFields'));
    const ri = this.routines().findIndex((_, i) =>
      Object.keys(fields).some((k) => k.startsWith(`routines.${i}.`)),
    );
    if (ri >= 0) this.openId.set(this.routines()[ri]!.id);
    queueMicrotask(() =>
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center' }),
    );
  }

  protected async remove(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.training.deleteTitle', { name: this.name() }),
      message: this.i18n.t('wellness.training.deleteBody'),
      confirmLabel: this.i18n.t('wellness.training.delete'),
      cancelLabel: this.i18n.t('wellness.training.minimums.cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      await this.service.remove(this.planId());
      this.toast.show(this.i18n.t('wellness.training.deleted'));
      await this.router.navigate(['/bienestar/entrenamiento']);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}

function emptyDays(): Record<Weekday, string | null> {
  return { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null, 7: null };
}

function mapDays(d: Record<Weekday, string | null>, fn: (v: string | null) => string | null) {
  return Object.fromEntries(WEEKDAYS.map((w) => [w, fn(d[w])])) as Record<Weekday, string | null>;
}

function newRoutine(name: string): PlanRoutine {
  return { id: crypto.randomUUID(), name, items: [] };
}

function blankItem(e: ExerciseEntry): PlanItem {
  return {
    id: crypto.randomUUID(),
    kind: 'strength',
    source: e.source,
    exerciseId: e.id,
    sets: null,
    repsMin: null,
    repsMax: null,
    seconds: null,
    weightKg: null,
    restS: null,
    minutes: null,
    distanceKm: null,
  };
}
