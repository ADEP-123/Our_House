import { Component, computed, inject, input } from '@angular/core';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { formatLength } from './units';
import type { Units } from './wellness.models';

type MeasureKey = 'neckCm' | 'armCm' | 'waistCm' | 'hipCm' | 'thighCm';

/** Dónde va cada banda sobre la silueta (y, de x1 a x2) y su etiqueta */
const BANDS: { key: MeasureKey; label: TranslationKey; y: number; x1: number; x2: number }[] = [
  { key: 'neckCm', label: 'wellness.body.neck', y: 50, x1: 63, x2: 77 },
  { key: 'armCm', label: 'wellness.body.arm', y: 96, x1: 99, x2: 110 },
  { key: 'waistCm', label: 'wellness.body.waist', y: 122, x1: 49, x2: 91 },
  { key: 'hipCm', label: 'wellness.body.hip', y: 160, x1: 45, x2: 95 },
  { key: 'thighCm', label: 'wellness.body.thigh', y: 204, x1: 74, x2: 92 },
];

/** Las etiquetas quedan a la derecha, repartidas para que no se encimen */
const LABEL_X = 148;
const LABEL_Y = [44, 90, 136, 182, 228];

/**
 * Silueta neutra con las medidas de la persona: una banda por medida y su valor al lado.
 * Usa los colores de la paleta (principal para la figura, secundario para las bandas con dato).
 */
@Component({
  selector: 'oh-body-figure',
  template: `
    <svg viewBox="0 0 280 300" role="img" [attr.aria-label]="i18n.t('wellness.body.figure')">
      <circle class="body" cx="70" cy="27" r="16" />
      <path class="body" [attr.d]="silhouette" />
      @for (b of bands(); track b.key; let i = $index) {
        <line
          class="band"
          [class.on]="b.value !== null"
          [attr.x1]="b.x1"
          [attr.x2]="b.x2"
          [attr.y1]="b.y"
          [attr.y2]="b.y"
        />
        <polyline
          class="leader"
          [class.on]="b.value !== null"
          [attr.points]="
            b.x2 +
            4 +
            ',' +
            b.y +
            ' ' +
            (LABEL_X - 10) +
            ',' +
            labelY[i] +
            ' ' +
            (LABEL_X - 4) +
            ',' +
            labelY[i]
          "
        />
        <text class="name" [attr.x]="LABEL_X" [attr.y]="labelY[i]! - 4">{{ b.name }}</text>
        <text
          class="value"
          [class.empty]="b.value === null"
          [attr.x]="LABEL_X"
          [attr.y]="labelY[i]! + 14"
        >
          {{ b.value ?? '—' }}
        </text>
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }
    svg {
      display: block;
      width: 100%;
      max-width: 340px;
      height: auto;
      margin-inline: auto;
    }
    .body {
      fill: var(--oh-primary-soft);
      stroke: color-mix(in srgb, var(--oh-primary) 55%, var(--oh-surface));
      stroke-width: 1.5;
      stroke-linejoin: round;
    }
    .band {
      stroke: var(--oh-border-strong);
      stroke-width: 2;
      stroke-dasharray: 3 3;
      stroke-linecap: round;
    }
    .band.on {
      stroke: var(--oh-secondary);
      stroke-width: 3;
      stroke-dasharray: none;
    }
    .leader {
      fill: none;
      stroke: var(--oh-border);
      stroke-width: 1;
    }
    .leader.on {
      stroke: color-mix(in srgb, var(--oh-secondary) 60%, var(--oh-surface));
    }
    .name {
      font-size: 11px;
      fill: var(--oh-text-muted);
    }
    .value {
      font-size: 16px;
      font-weight: 700;
      fill: var(--oh-text);
      font-variant-numeric: tabular-nums;
    }
    .value.empty {
      fill: var(--oh-border-strong);
      font-weight: 500;
    }
  `,
})
export class BodyFigureComponent {
  readonly measures = input.required<Record<MeasureKey, number | null>>();
  readonly units = input.required<Units>();
  /** Modo sin números: solo se marca qué medidas hay */
  readonly plain = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly LABEL_X = LABEL_X;
  protected readonly labelY = LABEL_Y;

  /** Figura de frente, simétrica sobre x = 70 (sin la cabeza, que es un círculo) */
  protected readonly silhouette = [
    'M63 42 L63 53 C52 55 42 57 37 66',
    'L30 118 L26 168 Q27 177 33 173 L39 122 L45 86',
    'L49 122 C46 138 44 150 45 166',
    'L49 286 Q49 291 55 291 L64 291 Q67 290 66 284 L68 182 Q70 178 72 182',
    'L74 284 Q73 290 76 291 L85 291 Q91 291 91 286 L95 166',
    'C96 150 94 138 91 122 L95 86',
    'L101 122 L107 173 Q113 177 114 168 L110 118 L103 66',
    'C98 57 88 55 77 53 L77 42 Z',
  ].join(' ');

  protected readonly bands = computed(() =>
    BANDS.map((b) => {
      const cm = this.measures()[b.key];
      return {
        ...b,
        name: this.i18n.t(b.label),
        value: cm == null ? null : this.plain() ? '✓' : formatLength(cm, this.units(), this.i18n.locale()),
      };
    }),
  );
}
