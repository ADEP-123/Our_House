import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { MAP_BACK, MAP_BODY, MAP_FRONT, Muscle, Region, mirror } from './muscles';

/** Estado del volumen semanal de un grupo (plan de entrenamiento) */
export type MuscleStatus = 'low' | 'ok' | 'high';

interface Zone {
  muscle: Muscle;
  region: Region;
  level: 'primary' | 'secondary' | 'off' | MuscleStatus;
}

/**
 * Mapa del cuerpo (frente y espalda) con los grupos que trabaja un ejercicio: principales en el color
 * secundario de la paleta, secundarios más suaves. Es la misma pieza que usará el aviso de grupos desatendidos.
 */
@Component({
  selector: 'oh-muscle-map',
  host: { '[class.compact]': 'compact()' },
  imports: [TPipe],
  template: `
    <div class="maps">
      @for (side of sides(); track side.id) {
        <figure>
          <svg viewBox="18 6 104 290" role="img" [attr.aria-label]="side.label">
            <circle class="body" cx="70" cy="27" r="16" />
            <path class="body" [attr.d]="body" />
            @for (z of side.zones; track $index) {
              @if ('e' in z.region) {
                <ellipse
                  [class]="z.level"
                  [attr.cx]="z.region.e[0]"
                  [attr.cy]="z.region.e[1]"
                  [attr.rx]="z.region.e[2]"
                  [attr.ry]="z.region.e[3]"
                />
              } @else {
                <polygon [class]="z.level" [attr.points]="z.region.p" />
              }
            }
          </svg>
          @if (!compact()) {
            <figcaption>{{ side.label }}</figcaption>
          }
        </figure>
      }
    </div>
    @if (status()) {
      <ul class="legend">
        <li><i class="low"></i>{{ 'wellness.training.volume.low' | t }}</li>
        <li><i class="ok"></i>{{ 'wellness.training.volume.ok' | t }}</li>
        <li><i class="high"></i>{{ 'wellness.training.volume.high' | t }}</li>
      </ul>
    } @else if (!compact()) {
      <ul class="legend">
        <li><i class="primary"></i>{{ 'wellness.exercises.primary' | t }}</li>
        @if (secondary().length) {
          <li><i class="secondary"></i>{{ 'wellness.exercises.secondary' | t }}</li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .maps {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    figure {
      display: grid;
      justify-items: center;
      gap: 4px;
      margin: 0;
    }
    svg {
      width: 100%;
      max-width: 130px;
      height: auto;
    }
    /* Miniatura (tarjeta del catálogo): del mismo alto que los dibujos */
    :host(.compact) svg {
      height: 128px;
      width: auto;
    }
    .body {
      fill: var(--oh-background);
      stroke: var(--oh-border-strong);
      stroke-width: 1.5;
      stroke-linejoin: round;
    }
    .off {
      fill: color-mix(in srgb, var(--oh-text) 7%, var(--oh-surface));
    }
    .primary {
      fill: var(--oh-secondary);
    }
    .secondary {
      fill: color-mix(in srgb, var(--oh-secondary) 35%, var(--oh-surface));
    }
    /* Volumen del plan: gris = desatendido, verde = bien, rojo = exceso */
    .low {
      fill: color-mix(in srgb, var(--oh-text) 22%, var(--oh-surface));
    }
    .ok {
      fill: var(--oh-success);
    }
    .high {
      fill: var(--oh-error);
    }
    figcaption {
      font-size: 0.8125rem;
      color: var(--oh-text-muted);
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 4px 16px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
      font-size: 0.8125rem;
      color: var(--oh-text-muted);
    }
    .legend li {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .legend i {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    .legend i.primary {
      background: var(--oh-secondary);
    }
    .legend i.secondary {
      background: color-mix(in srgb, var(--oh-secondary) 35%, var(--oh-surface));
    }
    .legend i.low {
      background: color-mix(in srgb, var(--oh-text) 22%, var(--oh-surface));
    }
    .legend i.ok {
      background: var(--oh-success);
    }
    .legend i.high {
      background: var(--oh-error);
    }
  `,
})
export class MuscleMapComponent {
  readonly primary = input<Muscle[]>([]);
  readonly secondary = input<Muscle[]>([]);
  /** Sin leyenda ni rótulos, del alto de las miniaturas */
  readonly compact = input(false);
  /** Con estado por grupo, el mapa muestra el volumen del plan en lugar de principales y secundarios */
  readonly status = input<Partial<Record<Muscle, MuscleStatus>> | null>(null);

  private readonly i18n = inject(I18n);
  protected readonly body = MAP_BODY;

  protected readonly sides = computed(() => [
    {
      id: 'front',
      label: this.i18n.t('wellness.exercises.frontView'),
      zones: this.zones(MAP_FRONT),
    },
    { id: 'back', label: this.i18n.t('wellness.exercises.backView'), zones: this.zones(MAP_BACK) },
  ]);

  private zones(map: Partial<Record<Muscle, Region[]>>): Zone[] {
    const p = new Set(this.primary());
    const s = new Set(this.secondary());
    const status = this.status();
    const out: Zone[] = [];
    for (const [muscle, regions] of Object.entries(map) as [Muscle, Region[]][]) {
      const level = status
        ? (status[muscle] ?? 'off')
        : p.has(muscle)
          ? 'primary'
          : s.has(muscle)
            ? 'secondary'
            : 'off';
      for (const r of regions) {
        out.push({ muscle, region: r, level });
        const m = mirror(r);
        if (m) out.push({ muscle, region: m, level });
      }
    }
    return out;
  }
}
