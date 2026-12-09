import { Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AvatarComponent } from '../../shared/avatar.component';
import { BodyFigureComponent } from './body-figure.component';
import type { FitnessPlan } from './fitness-calc';
import { MeasurementDialogComponent } from './measurement-dialog.component';
import { NumbersToggleComponent, hideNumbers } from './numbers-mode';
import { PracticeMode } from '../tutorial/practice-mode.service';
import { TutorialButtonComponent } from '../tutorial/tutorial-button.component';
import { WellnessPracticeBannerComponent } from './tutorial/wellness-practice-banner.component';
import { WellnessTour } from './tutorial/wellness-tour';
import { direction } from './progress/progress-logic';
import {
  defaultUnits,
  formatHeight,
  formatLength,
  formatNumber,
  formatWeight,
  formatWeightDelta,
} from './units';
import { WeightChartComponent } from './weight-chart.component';
import {
  CHART_RANGES,
  ChartRange,
  change4w,
  defaultRange,
  latestMeasures,
  weighInsIn,
} from './wellness-logic';
import { FitnessMe, Measurement, PersonView, SharedPerson, Units } from './wellness.models';
import { WellnessService } from './wellness.service';
import { WellnessNavComponent } from './wellness-nav.component';

const HISTORY_ROWS = 8;

/**
 * Bienestar: perfil físico de la persona (avance hacia la meta, energía del día, medidas, peso en el
 * tiempo e historial) y el progreso de quienes se lo comparten. /bienestar
 */
@Component({
  selector: 'oh-wellness-page',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    TPipe,
    AvatarComponent,
    BodyFigureComponent,
    WeightChartComponent,
    MeasurementDialogComponent,
    WellnessNavComponent,
    NumbersToggleComponent,
    TutorialButtonComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './wellness.page.html',
  styleUrls: ['./wellness.page.scss', './wellness-hero.scss'],
})
export class WellnessPage implements OnInit {
  private readonly service = inject(WellnessService);
  protected readonly i18n = inject(I18n);

  protected readonly me = signal<FitnessMe | null>(null);
  protected readonly people = signal<SharedPerson[]>([]);
  /** null = mi perfil; si no, el id de quien me comparte */
  protected readonly viewing = signal<string | null>(null);
  protected readonly other = signal<PersonView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly range = signal<ChartRange | null>(null);
  protected readonly showAll = signal(false);
  protected readonly ranges = CHART_RANGES;
  protected readonly dialog = viewChild(MeasurementDialogComponent);
  /** Modo sin números: tendencias en lugar de peso, medidas y calorías */
  protected readonly plain = hideNumbers();

  protected readonly profile = computed(() => this.me()?.profile ?? null);
  protected readonly plan = computed(() => this.me()?.plan ?? null);
  /** Mi unidad (también para ver a otras personas) */
  protected readonly units = computed<Units>(
    () => this.profile()?.units ?? defaultUnits(this.i18n.locale()),
  );
  protected readonly today = computed(
    () => this.me()?.today ?? new Date().toISOString().slice(0, 10),
  );

  /** Lo que se dibuja: mis medidas o las de la persona elegida (si comparte cifras) */
  protected readonly shownMeasurements = computed<Measurement[]>(() =>
    this.viewing() ? (this.other()?.measurements ?? []) : (this.me()?.measurements ?? []),
  );
  protected readonly shownPlan = computed<FitnessPlan | null>(() =>
    this.viewing() ? (this.other()?.plan ?? null) : this.plan(),
  );
  protected readonly activeRange = computed(
    () => this.range() ?? defaultRange(this.shownMeasurements(), this.today()),
  );
  protected readonly chartPoints = computed(() =>
    weighInsIn(this.shownMeasurements(), this.activeRange(), this.today()),
  );
  protected readonly measures = computed(() => latestMeasures(this.shownMeasurements()));
  protected readonly recentChange = computed(() =>
    change4w(this.shownMeasurements(), this.today()),
  );
  protected readonly history = computed(() => {
    const all = [...this.shownMeasurements()].reverse();
    return this.showAll() ? all : all.slice(0, HISTORY_ROWS);
  });

  /** Reparto de la meta diaria (en kcal) para la barra de macros */
  protected readonly macros = computed(() => {
    const t = this.plan()?.energy?.target;
    if (!t) return null;
    const parts = [
      {
        key: 'protein',
        label: 'wellness.energy.protein' as TranslationKey,
        grams: t.proteinG,
        kcal: t.proteinG * 4,
      },
      {
        key: 'carbs',
        label: 'wellness.energy.carbs' as TranslationKey,
        grams: t.carbsG,
        kcal: t.carbsG * 4,
      },
      {
        key: 'fat',
        label: 'wellness.energy.fat' as TranslationKey,
        grams: t.fatG,
        kcal: t.fatG * 9,
      },
    ];
    const total = parts.reduce((s, p) => s + p.kcal, 0) || 1;
    return parts.map((p) => ({ ...p, pct: Math.round((p.kcal / total) * 100) }));
  });

  private readonly practice = inject(PracticeMode);
  private readonly tour = inject(WellnessTour);

  constructor() {
    this.tour.register();
    // Al entrar o salir de la práctica del tutorial: los datos de práctica o los reales
    effect(() => {
      this.practice.revision();
      untracked(() => {
        this.viewing.set(null);
        void this.load();
        this.service
          .people()
          .then((p) => this.people.set(p))
          .catch(() => undefined);
      });
    });
  }

  async ngOnInit(): Promise<void> {
    // La primera vez en Bienestar: la vuelta rápida; después, el tutorial de Mi perfil
    this.tour.offer('wellness-profile');
  }

  protected async load(): Promise<void> {
    const revision = this.practice.revision();
    try {
      const me = await this.service.me();
      // Una respuesta que llega después de entrar o salir de la práctica ya no sirve
      if (revision !== this.practice.revision()) return;
      this.me.set(me);
      if (!this.practice.active()) this.tour.habits.set(me.habits);
      this.error.set(null);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  protected async view(id: string | null): Promise<void> {
    this.viewing.set(id);
    this.range.set(null);
    this.showAll.set(false);
    this.other.set(null);
    if (!id) return;
    try {
      this.other.set(await this.service.person(id));
      this.error.set(null);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
      this.viewing.set(null);
    }
  }

  protected openMeasure(m: Measurement | null = null): void {
    this.dialog()?.open(m);
  }

  protected onSaved(me: FitnessMe): void {
    this.me.set(me);
  }

  // ---------- Formatos ----------

  protected weight(kg: number): string {
    return formatWeight(kg, this.units(), this.i18n.locale());
  }

  protected delta(kg: number): string {
    return formatWeightDelta(kg, this.units(), this.i18n.locale());
  }

  protected length(cm: number): string {
    return formatLength(cm, this.units(), this.i18n.locale());
  }

  protected height(cm: number): string {
    return formatHeight(cm, this.units(), this.i18n.locale());
  }

  protected num(n: number, digits = 0): string {
    return formatNumber(n, this.i18n.locale(), digits);
  }

  protected date(iso: string, withYear = true): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      weekday: withYear ? undefined : 'short',
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
    });
  }

  protected goalLabel(goal: string): string {
    return this.i18n.t(`wellness.goals.${goal}` as TranslationKey);
  }

  protected directionLabel(d: 'down' | 'up' | 'steady'): string {
    return this.i18n.t(`wellness.shared.${d}`);
  }

  protected dir(kg: number) {
    return direction(kg, 0.3);
  }

  protected rangeLabel(id: ChartRange): string {
    return this.i18n.t(`wellness.chart.${id}`);
  }

  protected tapeSummary(m: Measurement): string {
    const parts: string[] = [];
    if (m.waistCm != null)
      parts.push(`${this.i18n.t('wellness.body.waist')} ${this.length(m.waistCm)}`);
    if (m.hipCm != null) parts.push(`${this.i18n.t('wellness.body.hip')} ${this.length(m.hipCm)}`);
    if (m.neckCm != null)
      parts.push(`${this.i18n.t('wellness.body.neck')} ${this.length(m.neckCm)}`);
    if (m.armCm != null) parts.push(`${this.i18n.t('wellness.body.arm')} ${this.length(m.armCm)}`);
    if (m.thighCm != null)
      parts.push(`${this.i18n.t('wellness.body.thigh')} ${this.length(m.thighCm)}`);
    return parts.join(', ');
  }

  protected fatOf(m: Measurement): number | null {
    return m.bodyFatPct ?? m.estimatedFatPct;
  }
}
