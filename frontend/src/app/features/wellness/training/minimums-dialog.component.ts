import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { openModal } from '../../../shared/modal';
import { ToastService } from '../../../shared/toast.service';
import { MUSCLES, Muscle } from '../exercises/muscles';
import { defaultMinimum } from './training-calc';
import { TrainingService } from './training.service';

/** Mínimo de series por semana de cada grupo (por debajo: desatendido; más de 2,5 veces: exceso) */
@Component({
  selector: 'oh-minimums-dialog',
  imports: [TPipe],
  template: `
    <dialog #dialog aria-labelledby="min-title">
      <form (submit)="$event.preventDefault(); save()" novalidate>
        <h2 id="min-title">{{ 'wellness.training.minimums.title' | t }}</h2>
        <p class="oh-muted">{{ 'wellness.training.minimums.intro' | t }}</p>
        <div class="grid">
          @for (m of muscles; track m) {
            <label>
              <span>{{ muscleName(m) }}</span>
              <input
                class="oh-input"
                type="number"
                inputmode="numeric"
                min="0"
                max="40"
                [value]="values()[m]"
                (input)="set(m, $any($event.target).value)"
              />
              <small class="oh-muted">{{
                'wellness.training.minimums.default' | t: { n: def(m) }
              }}</small>
            </label>
          }
        </div>
        @if (error(); as e) {
          <p class="oh-alert is-error" role="alert">{{ e }}</p>
        }
        <div class="actions">
          <button type="button" class="oh-btn oh-btn--text" (click)="reset()">
            {{ 'wellness.training.minimums.reset' | t }}
          </button>
          <span class="spacer"></span>
          <button type="button" class="oh-btn oh-btn--text" (click)="close()">
            {{ 'wellness.training.minimums.cancel' | t }}
          </button>
          <button type="submit" class="oh-btn oh-btn--filled" [disabled]="busy()">
            {{ 'wellness.training.minimums.save' | t }}
          </button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(94vw, 560px);
      max-height: 92vh;
      padding: 22px;
      border: 0;
      border-radius: var(--oh-radius-lg);
      background: var(--oh-surface);
      color: var(--oh-text);
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
    }
    @media (max-width: 599px) {
      dialog {
        width: 100vw;
        max-width: 100vw;
        margin: auto 0 0;
        border-radius: var(--oh-radius-lg) var(--oh-radius-lg) 0 0;
        padding: 18px 16px calc(16px + env(safe-area-inset-bottom));
      }
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }
    form {
      display: grid;
      gap: 12px;
    }
    h2 {
      font-size: 1.125rem;
    }
    .grid {
      display: grid;
      gap: 10px 12px;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    }
    label {
      display: grid;
      gap: 4px;
      font-size: 0.875rem;
      font-weight: 600;
    }
    small {
      font-weight: 400;
      font-size: 0.75rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .spacer {
      flex: 1;
    }
  `,
})
export class MinimumsDialogComponent {
  readonly saved = output<Record<Muscle, number>>();

  private readonly service = inject(TrainingService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly muscles = MUSCLES;
  protected readonly values = signal<Record<Muscle, number>>({} as Record<Muscle, number>);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  open(current: Record<Muscle, number>): void {
    this.values.set({ ...current });
    this.error.set(null);
    openModal(this.dialog().nativeElement);
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected muscleName(m: Muscle): string {
    return this.i18n.t(`wellness.muscles.${m}`);
  }

  protected def(m: Muscle): number {
    return defaultMinimum(m);
  }

  protected set(m: Muscle, raw: string): void {
    const n = Math.max(0, Math.min(40, Math.round(Number(raw) || 0)));
    this.values.update((v) => ({ ...v, [m]: n }));
  }

  protected reset(): void {
    this.values.set(
      Object.fromEntries(MUSCLES.map((m) => [m, defaultMinimum(m)])) as Record<Muscle, number>,
    );
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const minimums = await this.service.setMinimums(this.values());
      this.saved.emit(minimums);
      this.toast.show(this.i18n.t('wellness.training.minimums.saved'));
      this.close();
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}
