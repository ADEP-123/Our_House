import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { TrainingService, TrainingSettings } from './training.service';

/**
 * Recordatorio en Google Calendar: un evento de todo el día por cada día de entrenamiento del plan activo,
 * con aviso la víspera a la hora elegida. Sin Google configurado en el servidor no se muestra.
 */
@Component({
  selector: 'oh-calendar-reminders',
  imports: [RouterLink, TPipe],
  template: `
    @if (settings(); as s) {
      @if (s.google.available) {
        <section class="oh-panel box" aria-labelledby="cal-title">
          <h2 id="cal-title">{{ 'wellness.training.calendar.title' | t }}</h2>
          @if (!s.google.connected) {
            <p class="oh-muted">{{ 'wellness.training.calendar.connectHint' | t }}</p>
            <a class="oh-btn oh-btn--tonal" routerLink="/perfil" fragment="calendario">
              {{ 'wellness.training.calendar.connect' | t }}
            </a>
          } @else {
            <label class="check">
              <input
                type="checkbox"
                [checked]="s.calendar"
                [disabled]="busy()"
                (change)="save($any($event.target).checked, s.reminderHour)"
              />
              {{ 'wellness.training.calendar.toggle' | t }}
            </label>
            <label class="hour">
              <span>{{ 'wellness.training.calendar.hour' | t }}</span>
              <select
                class="oh-input"
                [disabled]="!s.calendar || busy()"
                (change)="save(s.calendar, +$any($event.target).value)"
              >
                @for (h of hours; track h) {
                  <option [value]="h" [selected]="h === s.reminderHour">{{ hourName(h) }}</option>
                }
              </select>
            </label>
            <p class="oh-hint">
              {{
                (hasActive()
                  ? 'wellness.training.calendar.hint'
                  : 'wellness.training.calendar.noActive'
                ) | t
              }}
            </p>
          }
        </section>
      }
    }
  `,
  styles: `
    .box {
      display: grid;
      gap: 10px;
      justify-items: start;
      padding: 18px;
    }
    h2 {
      font-size: 1.0625rem;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-size: 0.9375rem;
    }
    .check input {
      width: 20px;
      height: 20px;
      accent-color: var(--oh-primary);
    }
    .hour {
      display: grid;
      gap: 4px;
      font-size: 0.875rem;
      font-weight: 600;
    }
  `,
})
export class CalendarRemindersComponent implements OnInit {
  /** Hay un plan activo (sin él no hay recordatorios) */
  readonly hasActive = input(false);

  private readonly service = inject(TrainingService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);

  protected readonly settings = signal<TrainingSettings | null>(null);
  protected readonly busy = signal(false);
  protected readonly hours = Array.from({ length: 24 }, (_, h) => h);
  private readonly timeFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.i18n.locale(), {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'UTC',
      }),
  );

  async ngOnInit(): Promise<void> {
    try {
      this.settings.set(await this.service.settings());
    } catch {
      // Sin ajustes: no se muestra el bloque
    }
  }

  protected hourName(h: number): string {
    return this.timeFormat().format(new Date(Date.UTC(2024, 0, 1, h)));
  }

  protected async save(calendar: boolean, reminderHour: number): Promise<void> {
    this.busy.set(true);
    try {
      this.settings.set(await this.service.setSettings({ calendar, reminderHour }));
      this.toast.show(
        this.i18n.t(
          calendar ? 'wellness.training.calendar.saved' : 'wellness.training.calendar.off',
        ),
      );
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}
