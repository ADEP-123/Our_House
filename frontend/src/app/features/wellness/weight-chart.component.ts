import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { formatNumber, formatWeight, weightIn } from './units';
import { isoTime, niceAxis } from './wellness-logic';
import type { Units } from './wellness.models';

export interface WeightPoint {
  date: string;
  weightKg: number;
  trendKg: number;
}

const PAD = { top: 14, right: 12, bottom: 28, left: 40 };

/**
 * Peso en el tiempo: cada pesaje como un punto suave y la tendencia como la línea principal
 * (lo que importa es hacia dónde va, no el pesaje de un día). La meta, si hay, es una línea punteada.
 */
@Component({
  selector: 'oh-weight-chart',
  template: `
    <div class="legend" aria-hidden="true">
      <span><i class="sw trend"></i>{{ 'wellness.chart.trend' | t }}</span>
      <span><i class="sw dot"></i>{{ 'wellness.chart.weight' | t }}</span>
      @if (target(); as t) {
        <span
          ><i class="sw goal"></i>{{ 'wellness.chart.target' | t
          }}{{ plain() ? '' : ' · ' + weight(t) }}</span
        >
      }
    </div>
    <div class="wrap" (mouseleave)="hover.set(null)">
      <svg
        [attr.viewBox]="'0 0 ' + W() + ' ' + H()"
        [attr.width]="W()"
        [attr.height]="H()"
        role="img"
        [attr.aria-label]="i18n.t('wellness.chart.aria')"
      >
        @for (t of axis().ticks; track t) {
          <line
            class="grid"
            [attr.x1]="PAD.left"
            [attr.x2]="W() - PAD.right"
            [attr.y1]="y(t)"
            [attr.y2]="y(t)"
          />
          @if (!plain()) {
            <text class="axis" [attr.x]="PAD.left - 8" [attr.y]="y(t) + 4" text-anchor="end">
              {{ fmt(t) }}
            </text>
          }
        }
        @for (l of xLabels(); track l.x) {
          <text class="axis" [attr.x]="l.x" [attr.y]="H() - 8" [attr.text-anchor]="l.anchor">
            {{ l.text }}
          </text>
        }
        @if (targetY(); as ty) {
          <line
            class="goal"
            [attr.x1]="PAD.left"
            [attr.x2]="W() - PAD.right"
            [attr.y1]="ty"
            [attr.y2]="ty"
          />
        }
        @for (p of pts(); track p.date) {
          <circle class="dot" [attr.cx]="p.x" [attr.cy]="p.yw" r="3.5" />
        }
        <path class="trend" [attr.d]="trendPath()" />
        @if (hovered(); as p) {
          <line
            class="cross"
            [attr.x1]="p.x"
            [attr.x2]="p.x"
            [attr.y1]="PAD.top"
            [attr.y2]="H() - PAD.bottom"
          />
          <circle class="focus" [attr.cx]="p.x" [attr.cy]="p.yt" r="5" />
        }
        @for (p of pts(); track p.date; let i = $index) {
          <rect
            class="hit"
            [attr.x]="p.x - hitW(i).left"
            [attr.y]="PAD.top"
            [attr.width]="hitW(i).left + hitW(i).right"
            [attr.height]="H() - PAD.top - PAD.bottom"
            (mouseenter)="hover.set(i)"
            (click)="hover.set(i)"
          />
        }
      </svg>
      @if (hovered(); as p) {
        <div class="tip" [style.left.%]="tipLeft(p.x)" role="status">
          <strong>{{ p.label }}</strong>
          @if (!plain()) {
            <span>{{ 'wellness.chart.weight' | t }}: {{ weight(p.weightKg) }}</span>
            <span>{{ 'wellness.chart.trend' | t }}: {{ weight(p.trendKg) }}</span>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './weight-chart.component.scss',
  imports: [TPipe],
})
export class WeightChartComponent {
  readonly points = input.required<WeightPoint[]>();
  readonly units = input.required<Units>();
  readonly target = input<number | null>(null);
  /** Modo sin números: sin cifras en el eje ni en el globo */
  readonly plain = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly PAD = PAD;
  /** Se dibuja al ancho real (1 unidad = 1 px): los textos quedan del mismo tamaño en el celular y en el computador */
  protected readonly W = signal(640);
  protected readonly H = computed(() => (this.W() < 480 ? 200 : 240));

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    afterNextRender(() => {
      const measure = () => this.W.set(Math.max(260, Math.round(host.clientWidth)));
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(host);
      this.destroy = () => observer.disconnect();
    });
    inject(DestroyRef).onDestroy(() => this.destroy?.());
  }
  private destroy?: () => void;
  protected readonly hover = signal<number | null>(null);

  private readonly span = computed(() => {
    const p = this.points();
    const from = isoTime(p[0]?.date ?? '2000-01-01');
    const to = isoTime(p.at(-1)?.date ?? '2000-01-01');
    return { from, to: to === from ? from + 86_400_000 : to };
  });

  /**
   * Eje en la unidad de la persona. La meta entra solo si está cerca de los pesajes: si está lejos,
   * aplastaría la curva (queda en la leyenda con su valor).
   */
  private readonly targetShown = computed(() => {
    const t = this.target();
    if (t === null) return false;
    const values = this.points().flatMap((p) => [p.weightKg, p.trendKg]);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const reach = Math.max(hi - lo, 1.5);
    return t >= lo - reach && t <= hi + reach;
  });

  protected readonly axis = computed(() => {
    const values = this.points().flatMap((p) => [p.weightKg, p.trendKg]);
    if (this.targetShown()) values.push(this.target()!);
    const shown = values.map((v) => weightIn(v, this.units()));
    return niceAxis(Math.min(...shown), Math.max(...shown));
  });

  protected y(value: number): number {
    const { min, max } = this.axis();
    return PAD.top + ((max - value) / (max - min || 1)) * (this.H() - PAD.top - PAD.bottom);
  }

  private x(date: string): number {
    const { from, to } = this.span();
    return PAD.left + ((isoTime(date) - from) / (to - from)) * (this.W() - PAD.left - PAD.right);
  }

  protected readonly pts = computed(() =>
    this.points().map((p) => ({
      ...p,
      x: this.x(p.date),
      yw: this.y(weightIn(p.weightKg, this.units())),
      yt: this.y(weightIn(p.trendKg, this.units())),
      label: this.dateLabel(p.date, true),
    })),
  );

  protected readonly trendPath = computed(() =>
    this.pts()
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.yt.toFixed(1)}`)
      .join(' '),
  );

  protected readonly targetY = computed(() => {
    return this.targetShown() ? this.y(weightIn(this.target()!, this.units())) : null;
  });

  /** Fechas repartidas en el eje (una cada ~110 px); las de los extremos alineadas al borde */
  protected readonly xLabels = computed(() => {
    const { from, to } = this.span();
    const n = Math.max(2, Math.min(5, Math.floor((this.W() - PAD.left - PAD.right) / 110)));
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = from + ((to - from) * i) / n;
      const iso = new Date(t).toISOString().slice(0, 10);
      const anchor = i === 0 ? 'start' : i === n ? 'end' : 'middle';
      return { x: this.x(iso), text: this.dateLabel(iso, false), anchor };
    }).filter((l, i, all) => i === 0 || l.text !== all[i - 1]!.text);
  });

  protected readonly hovered = computed(() => {
    const i = this.hover();
    return i === null ? null : (this.pts()[i] ?? null);
  });

  /** Zona sensible de cada punto: hasta la mitad del camino a sus vecinos */
  protected hitW(i: number) {
    const p = this.pts();
    const left = i > 0 ? (p[i]!.x - p[i - 1]!.x) / 2 : 12;
    const right = i < p.length - 1 ? (p[i + 1]!.x - p[i]!.x) / 2 : 12;
    return { left, right };
  }

  /** El globo no se sale de los bordes */
  protected tipLeft(x: number): number {
    return Math.min(80, Math.max(20, (x / this.W()) * 100));
  }

  protected fmt(v: number): string {
    return formatNumber(v, this.i18n.locale(), 1);
  }

  protected weight(kg: number): string {
    return formatWeight(kg, this.units(), this.i18n.locale());
  }

  private dateLabel(iso: string, long: boolean): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      ...(long ? { year: 'numeric' } : {}),
    });
  }
}
