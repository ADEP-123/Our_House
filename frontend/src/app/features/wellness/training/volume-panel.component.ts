import { Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { MuscleMapComponent, MuscleStatus } from '../exercises/muscle-map.component';
import { MUSCLES, Muscle } from '../exercises/muscles';
import { formatNumber } from '../units';
import { EXCESS_FACTOR, volumeStatus } from './training-calc';

interface Row {
  muscle: Muscle;
  name: string;
  sets: number;
  min: number;
  status: MuscleStatus;
  /** Ancho de la barra: el mínimo queda en el 40 % y el exceso empieza en el 100 % */
  pct: number;
}

/**
 * Series por semana de cada grupo contra su mínimo: mapa del cuerpo (gris desatendido, verde bien, rojo exceso),
 * aviso con los grupos cortos y la lista con barras. Se usa en el resumen del plan y mientras se edita.
 */
@Component({
  selector: 'oh-volume-panel',
  imports: [TPipe, MuscleMapComponent],
  template: `
    <div class="top">
      <h2 [id]="headingId()">{{ 'wellness.training.volume.title' | t }}</h2>
      @if (editable()) {
        <button type="button" class="oh-btn oh-btn--text" (click)="editMinimums.emit()">
          {{ 'wellness.training.volume.minimums' | t }}
        </button>
      }
    </div>
    <p class="oh-muted intro">{{ 'wellness.training.volume.intro' | t }}</p>

    @if (low().length) {
      <p class="oh-alert warn" role="status">
        {{ 'wellness.training.volume.alertLow' | t: { list: low().join(', ') } }}
      </p>
    } @else {
      <p class="oh-alert is-success" role="status">{{ 'wellness.training.volume.allOk' | t }}</p>
    }
    @if (high().length) {
      <p class="oh-alert is-error">
        {{ 'wellness.training.volume.alertHigh' | t: { list: high().join(', ') } }}
      </p>
    }
    @if (note(); as n) {
      <p class="oh-muted note">{{ n }}</p>
    }

    <div class="body">
      <oh-muscle-map [status]="status()" />
      <ul class="rows">
        @for (r of rows(); track r.muscle) {
          <li [class]="r.status">
            <span class="name">{{ r.name }}</span>
            <span class="num">{{
              'wellness.training.volume.of' | t: { n: fmt(r.sets), min: r.min }
            }}</span>
            <span class="bar" aria-hidden="true"><i [style.width.%]="r.pct"></i></span>
          </li>
        }
      </ul>
    </div>
  `,
  styleUrl: './volume-panel.component.scss',
})
export class VolumePanelComponent {
  readonly volume = input.required<Record<string, number>>();
  readonly minimums = input.required<Record<Muscle, number>>();
  /** Aviso cuando la semana no es completa (descarga o recuperación) */
  readonly note = input<string | null>(null);
  readonly editable = input(true);
  readonly headingId = input('volume-title');
  readonly editMinimums = output();

  private readonly i18n = inject(I18n);

  protected readonly rows = computed<Row[]>(() =>
    MUSCLES.map((m) => {
      const sets = this.volume()[m] ?? 0;
      const min = this.minimums()[m] ?? 0;
      const top = Math.max(min * EXCESS_FACTOR, 1);
      return {
        muscle: m,
        name: this.i18n.t(`wellness.muscles.${m}`),
        sets,
        min,
        status: volumeStatus(sets, min),
        pct: Math.min(100, (sets / top) * 100),
      };
    }).sort(
      (a, b) => order(a.status) - order(b.status) || a.sets / (a.min || 1) - b.sets / (b.min || 1),
    ),
  );

  protected readonly status = computed(
    () =>
      Object.fromEntries(this.rows().map((r) => [r.muscle, r.status])) as Record<
        Muscle,
        MuscleStatus
      >,
  );
  protected readonly low = computed(() =>
    this.rows()
      .filter((r) => r.status === 'low')
      .map((r) => r.name),
  );
  protected readonly high = computed(() =>
    this.rows()
      .filter((r) => r.status === 'high')
      .map((r) => r.name),
  );

  protected fmt(n: number): string {
    return formatNumber(n, this.i18n.locale(), 1);
  }
}

/** Primero los desatendidos, luego el exceso y al final los que están bien */
const order = (s: MuscleStatus) => (s === 'low' ? 0 : s === 'high' ? 1 : 2);
