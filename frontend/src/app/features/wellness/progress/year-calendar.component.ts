import { Component, ElementRef, afterNextRender, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { CalendarDay } from './progress-logic';

/**
 * Calendario del último año: una columna por semana y un cuadro por día. Entrenado (color principal), comidas
 * anotadas (secundario) o ambos. Tocar un día abre su sesión, o el día de Nutrición si solo anotó comidas.
 */
@Component({
  selector: 'oh-year-calendar',
  imports: [RouterLink, TPipe],
  template: `
    <div class="scroll">
      <div
        class="grid"
        role="img"
        [attr.aria-label]="summary()"
        [style.grid-template-columns]="'repeat(' + weeks().length + ', var(--cell))'"
      >
        @for (m of months(); track m.col) {
          <span class="month" aria-hidden="true" [style.grid-column]="m.col + 1 + ' / span 3'">{{
            m.name
          }}</span>
        }
        @for (week of weeks(); track week[0]!.date) {
          <div class="week">
            @for (d of week; track d.date) {
              @if (d.sessionId) {
                <a
                  tabindex="-1"
                  [class]="kind(d)"
                  [title]="title(d)"
                  [routerLink]="['/bienestar/entrenamiento/historial', d.sessionId]"
                ></a>
              } @else if (d.logged) {
                <a
                  tabindex="-1"
                  [class]="kind(d)"
                  [title]="title(d)"
                  routerLink="/bienestar/nutricion"
                  [queryParams]="{ fecha: d.date }"
                ></a>
              } @else {
                <span [class]="kind(d)"></span>
              }
            }
          </div>
        }
      </div>
    </div>
    <ul class="legend" aria-hidden="true">
      <li><i class="t"></i>{{ 'wellness.dash.calTrained' | t }}</li>
      <li><i class="l"></i>{{ 'wellness.dash.calLogged' | t }}</li>
      <li><i class="tl"></i>{{ 'wellness.dash.calBoth' | t }}</li>
    </ul>
  `,
  styles: `
    :host {
      display: block;
      --cell: 12px;
      --gap: 3px;
    }
    .scroll {
      overflow-x: auto;
      padding-bottom: 4px;
    }
    .grid {
      display: grid;
      gap: var(--gap);
      width: max-content;
    }
    .month {
      grid-row: 1;
      font-size: 0.6875rem;
      line-height: 16px;
      color: var(--oh-text-muted);
      white-space: nowrap;
    }
    .week {
      grid-row: 2;
      display: grid;
      grid-template-rows: repeat(7, var(--cell));
      gap: var(--gap);
    }
    .week > * {
      display: block;
      border-radius: 3px;
      background: color-mix(in srgb, var(--oh-text) 8%, transparent);
    }
    .t {
      background: var(--oh-primary) !important;
    }
    .l {
      background: color-mix(in srgb, var(--oh-secondary) 55%, transparent) !important;
    }
    .tl {
      background: var(--oh-primary) !important;
      box-shadow: inset 0 0 0 2px var(--oh-secondary);
    }
    .f {
      visibility: hidden;
    }
    a:hover {
      outline: 2px solid var(--oh-text);
      outline-offset: 1px;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
      font-size: 0.8125rem;
      color: var(--oh-text-muted);
      li {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      i {
        width: var(--cell);
        height: var(--cell);
        border-radius: 3px;
      }
    }
  `,
})
export class YearCalendarComponent {
  readonly weeks = input.required<CalendarDay[][]>();
  private readonly i18n = inject(I18n);

  constructor() {
    // Lo reciente queda a la vista: en el celular el calendario empieza desplazado al final
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    afterNextRender(() => {
      const scroll = host.querySelector('.scroll');
      if (scroll) scroll.scrollLeft = scroll.scrollWidth;
    });
  }

  /** Nombre del mes sobre la primera semana de cada mes (sin dos nombres encimados) */
  protected readonly months = computed(() => {
    const w = this.weeks();
    const out = w
      .map((week, col) => ({ col, date: week[0]!.date }))
      .filter((x, col) => col === 0 || x.date.slice(0, 7) !== w[col - 1]![0]!.date.slice(0, 7))
      .map((x) => ({
        col: x.col,
        name: new Date(`${x.date}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
          month: 'short',
        }),
      }));
    return out.filter((m, i) =>
      i === 0 ? (out[1]?.col ?? 99) - m.col >= 3 : m.col - out[i - 1]!.col >= 3,
    );
  });

  protected readonly summary = computed(() => {
    const days = this.weeks().flat();
    return this.i18n.t('wellness.dash.calSummary', {
      trained: days.filter((d) => d.sessionId).length,
      logged: days.filter((d) => d.logged).length,
    });
  });

  protected kind(d: CalendarDay): string {
    if (d.future) return 'f';
    return d.sessionId && d.logged ? 'tl' : d.sessionId ? 't' : d.logged ? 'l' : '';
  }

  protected title(d: CalendarDay): string {
    const date = new Date(`${d.date}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const what = d.sessionId && d.logged ? 'calBoth' : d.sessionId ? 'calTrained' : 'calLogged';
    return `${date}: ${this.i18n.t(`wellness.dash.${what}`)}`;
  }
}
