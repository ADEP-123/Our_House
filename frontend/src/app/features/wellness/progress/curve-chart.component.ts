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
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { isoTime, niceAxis } from '../wellness-logic';

export interface CurveChartPoint {
  date: string;
  value: number;
  sessionId: string;
}

const PAD = { top: 14, right: 14, bottom: 28, left: 44 };

/**
 * Curva de un ejercicio (una marca por sesión). Tocar un punto, o recorrerlos con las flechas, muestra su valor
 * y el enlace a esa sesión.
 */
@Component({
  selector: 'oh-curve-chart',
  imports: [RouterLink, TPipe],
  template: `
    <div class="wrap">
      <svg
        [attr.viewBox]="'0 0 ' + W() + ' ' + H()"
        [attr.width]="W()"
        [attr.height]="H()"
        role="img"
        tabindex="0"
        [attr.aria-label]="label()"
        (keydown)="key($event)"
      >
        @for (t of axis().ticks; track t) {
          <line
            class="grid"
            [attr.x1]="PAD.left"
            [attr.x2]="W() - PAD.right"
            [attr.y1]="y(t)"
            [attr.y2]="y(t)"
          />
          <text class="axis" [attr.x]="PAD.left - 8" [attr.y]="y(t) + 4" text-anchor="end">
            {{ format()(t) }}
          </text>
        }
        @if (pts().length) {
          <text class="axis" [attr.x]="PAD.left" [attr.y]="H() - 8">{{ pts()[0]!.label }}</text>
          <text class="axis" [attr.x]="W() - PAD.right" [attr.y]="H() - 8" text-anchor="end">
            {{ pts().at(-1)!.label }}
          </text>
        }
        <path class="line" [attr.d]="path()" />
        @for (p of pts(); track p.sessionId; let i = $index) {
          <circle
            class="dot"
            [class.on]="sel() === i"
            [attr.cx]="p.x"
            [attr.cy]="p.y"
            [attr.r]="sel() === i ? 6 : 4"
          />
        }
        @for (p of pts(); track p.sessionId; let i = $index) {
          <rect
            class="hit"
            [attr.x]="p.x - hit(i).left"
            [attr.y]="PAD.top"
            [attr.width]="hit(i).left + hit(i).right"
            [attr.height]="H() - PAD.top - PAD.bottom"
            (mouseenter)="sel.set(i)"
            (click)="sel.set(i)"
          />
        }
      </svg>
      @if (selected(); as p) {
        <div class="tip" [style.left.%]="tipLeft(p.x)" role="status">
          <strong>{{ p.long }}</strong>
          <span>{{ format()(p.value) }}</span>
          <a [routerLink]="['/bienestar/entrenamiento/historial', p.sessionId]">{{
            'wellness.dash.openSession' | t
          }}</a>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .wrap {
      position: relative;
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
      border-radius: 8px;
    }
    svg:focus-visible {
      outline: 2px solid var(--oh-primary);
      outline-offset: 4px;
    }
    .grid {
      stroke: var(--oh-border);
    }
    .axis {
      fill: var(--oh-text-muted);
      font-size: 12px;
    }
    .line {
      fill: none;
      stroke: var(--oh-primary);
      stroke-width: 2.5;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .dot {
      fill: var(--oh-surface);
      stroke: var(--oh-primary);
      stroke-width: 2;
    }
    .dot.on {
      fill: var(--oh-primary);
    }
    .hit {
      fill: transparent;
      cursor: pointer;
    }
    .tip {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      display: grid;
      gap: 2px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--oh-surface);
      border: 1px solid var(--oh-border);
      box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
      font-size: 0.8125rem;
      white-space: nowrap;
    }
    .tip a {
      color: var(--oh-primary);
      font-weight: 600;
    }
  `,
})
export class CurveChartComponent {
  readonly points = input.required<CurveChartPoint[]>();
  readonly format = input.required<(v: number) => string>();
  readonly label = input.required<string>();

  private readonly i18n = inject(I18n);
  protected readonly PAD = PAD;
  protected readonly W = signal(640);
  protected readonly H = computed(() => (this.W() < 480 ? 190 : 220));
  /** Punto elegido: el último al abrir */
  protected readonly sel = signal<number | null>(null);
  private destroy?: () => void;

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

  protected readonly axis = computed(() => {
    const v = this.points().map((p) => p.value);
    return niceAxis(Math.min(...v), Math.max(...v));
  });

  protected y(value: number): number {
    const { min, max } = this.axis();
    return PAD.top + ((max - value) / (max - min || 1)) * (this.H() - PAD.top - PAD.bottom);
  }

  protected readonly pts = computed(() => {
    const p = this.points();
    const from = isoTime(p[0]?.date ?? '2000-01-01');
    const span = isoTime(p.at(-1)?.date ?? '2000-01-01') - from || 1;
    const single = p.length === 1;
    return p.map((x) => ({
      ...x,
      x: single
        ? this.W() / 2
        : PAD.left + ((isoTime(x.date) - from) / span) * (this.W() - PAD.left - PAD.right),
      y: this.y(x.value),
      label: this.dateLabel(x.date, false),
      long: this.dateLabel(x.date, true),
    }));
  });

  protected readonly path = computed(() =>
    this.pts()
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' '),
  );

  protected readonly selected = computed(() => {
    const i = this.sel();
    return i === null ? null : (this.pts()[i] ?? null);
  });

  protected hit(i: number) {
    const p = this.pts();
    return {
      left: i > 0 ? (p[i]!.x - p[i - 1]!.x) / 2 : 12,
      right: i < p.length - 1 ? (p[i + 1]!.x - p[i]!.x) / 2 : 12,
    };
  }

  /** Flechas: recorrer los puntos con el teclado */
  protected key(e: KeyboardEvent): void {
    const n = this.pts().length;
    if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const i = this.sel() ?? n;
    this.sel.set(Math.min(n - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1))));
  }

  protected tipLeft(x: number): number {
    return Math.min(80, Math.max(20, (x / this.W()) * 100));
  }

  private dateLabel(iso: string, long: boolean): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      ...(long ? { year: 'numeric' } : {}),
    });
  }
}
