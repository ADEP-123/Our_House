import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';
import { WellnessTour } from '../tutorial/wellness-tour';
import { InfoTipComponent } from '../info-tip.component';
import { toApiError } from '../../../core/api/api-error';
import { I18n, TranslationKey } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { MUSCLES, Muscle } from '../exercises/muscles';
import { NumbersToggleComponent, hideNumbers } from '../numbers-mode';
import { ExerciseIndexService } from '../training/exercise-index.service';
import { doneVolume } from '../training/session-logic';
import { defaultMinimum, type ExerciseSource } from '../training/training-calc';
import { TrainingService } from '../training/training.service';
import { VolumePanelComponent } from '../training/volume-panel.component';
import {
  defaultUnits,
  formatLength,
  formatNumber,
  formatWeight,
  formatWeightDelta,
  weightIn,
  weightUnit,
} from '../units';
import { WeightChartComponent } from '../weight-chart.component';
import { WellnessNavComponent } from '../wellness-nav.component';
import type { Units } from '../wellness.models';
import { CurveChartComponent, CurveChartPoint } from './curve-chart.component';
import {
  achievementText,
  calendarWeeks,
  direction,
  kcalStatus,
  pctChange,
  weeklySets,
  weeksElapsed,
} from './progress-logic';
import { YearCalendarComponent } from './year-calendar.component';
import { ProgressGroupComponent } from './progress-group.component';
import { buildSheets, toCsv } from './progress-export';
import {
  Achievement,
  CurvePoint,
  PROGRESS_RANGES,
  ProgressRange,
  ProgressService,
  ProgressView,
  RecordHit,
} from './progress.service';

type Metric = 'weightKg' | 'e1rm' | 'reps' | 'seconds';

/**
 * Progreso: cómo voy en el período elegido (comparado con el anterior del mismo largo). Peso y medidas,
 * entrenamiento (cumplimiento, racha, volumen, récords, curva de un ejercicio y mapa muscular), nutrición y el
 * calendario del año. En modo sin números se ven tendencias en lugar de peso y calorías. /bienestar/progreso
 */
@Component({
  selector: 'oh-progress-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    NumbersToggleComponent,
    WeightChartComponent,
    VolumePanelComponent,
    CurveChartComponent,
    YearCalendarComponent,
    ProgressGroupComponent,
    WellnessPracticeBannerComponent,
    InfoTipComponent,
  ],
  templateUrl: './progress.page.html',
  styleUrl: './progress.page.scss',
})
export class ProgressPage implements OnInit {
  private readonly service = inject(ProgressService);
  private readonly training = inject(TrainingService);
  private readonly index = inject(ExerciseIndexService);
  protected readonly i18n = inject(I18n);

  protected readonly ranges = PROGRESS_RANGES;
  protected readonly range = signal<ProgressRange>('3m');
  protected readonly view = signal<ProgressView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly plain = hideNumbers();
  protected readonly minimums = signal<Record<Muscle, number> | null>(null);

  protected readonly units = computed<Units>(
    () => this.view()?.units ?? defaultUnits(this.i18n.locale()),
  );
  /** Sin calorías: modo sin números o modo hábitos (supervisados) */
  protected readonly noKcal = computed(() => this.plain() || !!this.view()?.habits);

  // ---------- Entrenamiento ----------

  protected readonly volumeWeeks = computed(() => {
    const weeks = this.view()?.training.weeks ?? [];
    const top = Math.max(1, ...weeks.map((w) => w.volumeKg));
    return weeks.map((w) => ({ ...w, pct: (w.volumeKg / top) * 100, label: this.short(w.week) }));
  });

  /** Promedio de series por semana de cada músculo en el período, contra los mínimos */
  protected readonly muscleSets = computed(() => {
    const v = this.view();
    if (!v || !v.training.doneSets.length) return null;
    return weeklySets(
      doneVolume(v.training.doneSets, this.index.musclesOf),
      weeksElapsed(v.from, v.to),
    );
  });
  protected readonly muscleMinimums = computed(
    () =>
      this.minimums() ??
      (Object.fromEntries(MUSCLES.map((m) => [m, defaultMinimum(m)])) as Record<Muscle, number>),
  );

  // ---------- Curva de un ejercicio ----------

  protected readonly curveKey = signal<string | null>(null);
  protected readonly curveMetric = signal<Metric>('e1rm');
  protected readonly curve = signal<CurvePoint[]>([]);
  protected readonly exercises = computed(() =>
    (this.view()?.training.exercises ?? []).map((e) => ({ ...e, name: this.exerciseName(e.key) })),
  );
  /** Las medidas que tiene la curva (sin peso solo repeticiones) */
  protected readonly metrics = computed<Metric[]>(() => {
    const c = this.curve();
    return (['e1rm', 'weightKg', 'reps', 'seconds'] as Metric[]).filter((m) =>
      c.some((p) => p[m] !== null && p[m] !== undefined),
    );
  });
  protected readonly curvePoints = computed<CurveChartPoint[]>(() => {
    const m = this.curveMetric();
    return this.curve()
      .filter((p) => p[m] !== null && p[m] !== undefined)
      .map((p) => ({
        date: p.date,
        sessionId: p.sessionId,
        value: m === 'reps' || m === 'seconds' ? p[m]! : weightIn(p[m]!, this.units()),
      }));
  });
  protected readonly curveFormat = computed(() => {
    const m = this.curveMetric();
    const unit = weightUnit(this.units());
    return (v: number) =>
      m === 'reps'
        ? this.i18n.t('wellness.dash.repsN', { n: this.num(v) })
        : m === 'seconds'
          ? `${this.num(v)} s`
          : `${formatNumber(v, this.i18n.locale(), 1)} ${unit}`;
  });

  // ---------- Calendario ----------

  protected readonly calendar = computed(() => {
    const v = this.view();
    return v ? calendarWeeks(v.calendar.from, v.today, v.calendar.trained, v.calendar.logged) : [];
  });

  // ---------- Celebración ----------

  private readonly dismissed = signal(false);
  protected readonly celebrate = computed(() =>
    this.dismissed() ? null : (this.view()?.celebrate ?? null),
  );

  protected achievement(a: Achievement) {
    return achievementText(a, (k, p) => this.i18n.t(k as TranslationKey, p), this.i18n.locale());
  }

  /** Cerrar la tarjeta marca como vistos todos los logros */
  protected async dismiss(): Promise<void> {
    this.dismissed.set(true);
    await this.service.seen().catch(() => undefined);
  }

  // ---------- Exportar ----------

  protected readonly exporting = signal(false);
  protected readonly exportError = signal<string | null>(null);

  /** Excel con todas las hojas, o un .zip con un CSV por hoja; del período elegido */
  protected async download(format: 'xlsx' | 'csv'): Promise<void> {
    this.exporting.set(true);
    this.exportError.set(null);
    try {
      const locale = this.i18n.locale();
      const sheets = buildSheets(
        await this.service.exportData(this.range()),
        this.view(),
        locale,
        (source, id) => this.exerciseName(`${source}:${id}`),
      );
      const name = `${this.i18n.t('wellness.export.file')}-${this.view()?.to ?? ''}`;
      if (format === 'csv') {
        const { zipSync, strToU8 } = await import('fflate');
        const files = Object.fromEntries(
          sheets.map((s) => [`${s.name}.csv`, strToU8(toCsv(s, locale))]),
        );
        save(new Blob([zipSync(files)], { type: 'application/zip' }), `${name}.zip`);
        return;
      }
      const { default: writeXlsxFile } = await import('write-excel-file/browser');
      const data = sheets.map((s) =>
        s.rows.map((row, i) =>
          row.map((v, c) =>
            i === 0
              ? { value: v, fontWeight: 'bold' as const }
              : s.dates.includes(c) && typeof v === 'string'
                ? { value: new Date(`${v}T00:00:00Z`), type: Date, format: 'yyyy-mm-dd' }
                : v === null
                  ? null
                  : { value: v },
          ),
        ),
      );
      const blob = await writeXlsxFile(
        data.map((d, i) => ({
          sheet: sheets[i]!.name,
          data: d as never,
          columns: sheets[i]!.rows[0]!.map((_, c) => ({ width: c === 0 ? 12 : 16 })),
        })),
      ).toBlob();
      save(blob, `${name}.xlsx`);
    } catch (err) {
      this.exportError.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.exporting.set(false);
    }
  }

  private readonly practice = inject(PracticeMode);
  private readonly tour = inject(WellnessTour);

  constructor() {
    this.tour.register();
    // Al entrar o salir de la práctica del tutorial: los datos de práctica o los reales
    effect(() => {
      this.practice.revision();
      untracked(() => {
        this.dismissed.set(false);
        void this.load();
      });
    });
  }

  ngOnInit(): void {
    void this.index.load();
    this.training
      .list()
      .then((p) => this.minimums.set(p.minimums))
      .catch(() => undefined);
    // La primera vez en Bienestar, la vuelta rápida (Progreso no tiene tutorial propio)
    this.tour.offer(null);
  }

  protected async setRange(r: ProgressRange): Promise<void> {
    if (r === this.range()) return;
    this.range.set(r);
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const revision = this.practice.revision();
    try {
      const v = await this.service.overview(this.range());
      if (revision !== this.practice.revision()) return;
      this.view.set(v);
      this.error.set(null);
      const keep = v.training.exercises.some((e) => e.key === this.curveKey());
      await this.pickExercise(keep ? this.curveKey() : (v.training.exercises[0]?.key ?? null));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  protected async pickExercise(key: string | null): Promise<void> {
    this.curveKey.set(key);
    if (!key || this.view()?.offline) {
      this.curve.set([]);
      return;
    }
    try {
      this.curve.set(await this.service.curve(key, this.range()));
      if (!this.metrics().includes(this.curveMetric()))
        this.curveMetric.set(this.metrics()[0] ?? 'e1rm');
    } catch {
      this.curve.set([]);
    }
  }

  // ---------- Textos ----------

  /** Clave armada en la plantilla (curva y macros) */
  protected key(k: string): TranslationKey {
    return k as TranslationKey;
  }

  protected rangeLabel(r: ProgressRange): string {
    return this.i18n.t(`wellness.dash.ranges.${r}`);
  }

  protected exerciseName(key: string): string {
    const [source, ...id] = key.split(':');
    const e = this.index.find(source as ExerciseSource, id.join(':'));
    return e
      ? e.name[this.i18n.locale() === 'en' ? 'en' : 'es']
      : this.i18n.t('wellness.dash.unknownExercise');
  }

  protected recordValue(r: RecordHit): string {
    if (r.kind === 'seconds') return `${r.value} s`;
    return r.kind === 'reps'
      ? this.i18n.t('wellness.dash.repsN', { n: r.value })
      : formatWeight(r.value, this.units(), this.i18n.locale());
  }

  protected recordKind(r: RecordHit): string {
    return this.i18n.t(`wellness.dash.recordKinds.${r.kind}`);
  }

  /** "↑ 12 %" contra el período anterior; null sin anterior */
  protected vsPct(now: number, prev: number | null): string | null {
    const pct = pctChange(now, prev);
    if (pct === null) return prev === 0 && now > 0 ? this.i18n.t('wellness.dash.vsNew') : null;
    return pct === 0
      ? this.i18n.t('wellness.dash.vsSame')
      : `${pct > 0 ? '↑' : '↓'} ${this.num(Math.abs(pct))} %`;
  }

  /** Cumplimiento: diferencia en puntos */
  protected vsPoints(now: number | null, prev: number | null): string | null {
    if (now === null || prev === null) return null;
    const d = now - prev;
    return d === 0
      ? this.i18n.t('wellness.dash.vsSame')
      : this.i18n.t('wellness.dash.vsPoints', { arrow: d > 0 ? '↑' : '↓', n: Math.abs(d) });
  }

  /** Cambio de peso: cifra o, en modo sin números, hacia dónde va */
  protected weightChange(kg: number): string {
    return this.plain()
      ? this.i18n.t(`wellness.dash.dir.${direction(kg, 0.3)}` as TranslationKey)
      : formatWeightDelta(kg, this.units(), this.i18n.locale());
  }

  protected lengthChange(cm: number): string {
    if (this.plain())
      return this.i18n.t(`wellness.dash.dir.${direction(cm, 0.5)}` as TranslationKey);
    const text = formatLength(Math.abs(cm), this.units(), this.i18n.locale());
    return cm === 0 ? text : `${cm > 0 ? '+' : '−'}${text}`;
  }

  protected fatChange(pct: number): string {
    if (this.plain())
      return this.i18n.t(`wellness.dash.dir.${direction(pct, 0.3)}` as TranslationKey);
    return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${this.num(Math.abs(pct), 1)} %`;
  }

  protected kcalState(avg: number, goal: number): string {
    return this.i18n.t(`wellness.dash.kcal.${kcalStatus(avg, goal)}`);
  }

  protected barPct(value: number, goal: number): number {
    return goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  }

  protected kg(n: number): string {
    return `${this.num(weightIn(n, this.units()))} ${weightUnit(this.units())}`;
  }

  protected liters(ml: number): string {
    return `${formatNumber(ml / 1000, this.i18n.locale(), 1)} L`;
  }

  protected num(n: number, digits = 0): string {
    return formatNumber(n, this.i18n.locale(), digits);
  }

  protected date(iso: string): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  protected short(iso: string): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
    });
  }
}

function save(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
