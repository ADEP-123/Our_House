import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { openModal } from '../../../shared/modal';
import { exerciseById } from '../exercises/exercise-catalog';
import { ExerciseLibraryService } from '../exercises/exercise-library.service';
import { MuscleMapComponent } from '../exercises/muscle-map.component';
import type { Muscle } from '../exercises/muscles';
import type { ExerciseEntry } from './exercise-index.service';
import { ExerciseThumbComponent } from './exercise-thumb.component';

interface Steps {
  list: string[];
  tip: string | null;
  /** La biblioteca sin traducción: los pasos van en inglés */
  english: boolean;
}

/**
 * Vista previa de un ejercicio sin salir de la pantalla (el plan sin guardar no se pierde):
 * en movimiento, músculos y pasos. Desde el buscador trae el botón para elegirlo.
 */
@Component({
  selector: 'oh-exercise-preview',
  imports: [TPipe, ExerciseThumbComponent, MuscleMapComponent],
  template: `
    <dialog #dialog aria-labelledby="preview-title" (close)="closed()">
      @if (entry(); as e) {
        <div class="head">
          <h2 id="preview-title">{{ e.name[locale()] }}</h2>
          <button type="button" class="oh-btn oh-btn--text" (click)="close(false)">
            {{ 'wellness.training.picker.close' | t }}
          </button>
        </div>
        <div class="body">
          <div class="media">
            <oh-exercise-thumb [entry]="e" [large]="true" />
          </div>

          <section aria-labelledby="preview-how">
            <h3 id="preview-how">{{ 'wellness.exercises.how' | t }}</h3>
            @if (steps(); as s) {
              @if (s.english) {
                <p class="notice">{{ 'wellness.library.englishOnly' | t }}</p>
              }
              @if (s.list.length) {
                <ol [attr.lang]="s.english ? 'en' : null">
                  @for (step of s.list; track $index) {
                    <li>{{ step }}</li>
                  }
                </ol>
              } @else {
                <p class="oh-muted">{{ 'wellness.training.preview.noSteps' | t }}</p>
              }
              @if (s.tip) {
                <p class="tip">
                  <strong>{{ 'wellness.exercises.tip' | t }}</strong> {{ s.tip }}
                </p>
              }
            } @else if (stepsError()) {
              <p class="oh-muted">{{ 'wellness.library.stepsError' | t }}</p>
            } @else {
              <p class="oh-muted" role="status">{{ 'common.loading' | t }}</p>
            }
          </section>
          <section aria-labelledby="preview-muscles" class="muscles">
            <h3 id="preview-muscles">{{ 'wellness.exercises.muscles' | t }}</h3>
            <oh-muscle-map [primary]="e.primary" [secondary]="e.secondary" />
            <dl>
              <div>
                <dt>{{ 'wellness.exercises.primary' | t }}</dt>
                <dd>{{ names(e.primary) }}</dd>
              </div>
              @if (e.secondary.length) {
                <div>
                  <dt>{{ 'wellness.exercises.secondary' | t }}</dt>
                  <dd>{{ names(e.secondary) }}</dd>
                </div>
              }
            </dl>
          </section>
        </div>
        @if (action(); as a) {
          <div class="actions">
            <button type="button" class="oh-btn oh-btn--filled" (click)="close(true)">
              {{ a }}
            </button>
          </div>
        }
      }
    </dialog>
  `,
  styles: `
    dialog {
      width: min(94vw, 560px);
      max-height: 92vh;
      padding: 18px;
      border: 0;
      border-radius: var(--oh-radius-lg);
      background: var(--oh-surface);
      color: var(--oh-text);
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);

      &[open] {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
    }

    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;

      h2 {
        font-size: 1.125rem;
      }
    }

    .body {
      display: grid;
      gap: 16px;
      overflow-y: auto;
    }

    .media {
      padding: 8px;
      border-radius: var(--oh-radius-sm);
      background: var(--oh-background);
    }

    h3 {
      margin-bottom: 6px;
      font-size: 1rem;
    }

    .muscles {
      display: grid;
      grid-template-columns: 150px minmax(0, 1fr);
      align-items: center;
      gap: 6px 14px;

      h3 {
        grid-column: 1 / -1;
      }
    }

    dl {
      display: grid;
      gap: 8px;
      font-size: 0.9375rem;

      dt {
        font-weight: 600;
      }

      dd {
        margin: 0;
      }
    }

    ol {
      display: grid;
      gap: 6px;
      padding-left: 1.25rem;
      line-height: 1.5;
    }

    .notice,
    .tip {
      margin-top: 8px;
      font-size: 0.9375rem;
    }

    .actions {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class ExercisePreviewComponent {
  private readonly i18n = inject(I18n);
  private readonly library = inject(ExerciseLibraryService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly locale = this.i18n.locale;
  protected readonly entry = signal<ExerciseEntry | null>(null);
  protected readonly action = signal<string | null>(null);
  protected readonly steps = signal<Steps | null>(null);
  protected readonly stepsError = signal(false);
  private resolve: ((chosen: boolean) => void) | null = null;
  private chosen = false;
  private request = 0;

  /** Abre la vista previa; con `action` muestra ese botón y devuelve true si se toca */
  open(e: ExerciseEntry, action: string | null = null): Promise<boolean> {
    this.resolve?.(false);
    this.entry.set(e);
    this.action.set(action);
    this.chosen = false;
    void this.loadSteps(e);
    openModal(this.dialog().nativeElement);
    return new Promise((r) => (this.resolve = r));
  }

  protected close(chosen: boolean): void {
    this.chosen = chosen;
    this.dialog().nativeElement.close();
  }

  protected closed(): void {
    this.resolve?.(this.chosen);
    this.resolve = null;
  }

  protected names(list: Muscle[]): string {
    return list.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', ');
  }

  private async loadSteps(e: ExerciseEntry): Promise<void> {
    const id = ++this.request;
    const locale = this.locale();
    this.steps.set(null);
    this.stepsError.set(false);
    if (e.source === 'drawn') {
      const ex = exerciseById(e.id);
      this.steps.set({
        list: ex?.steps[locale] ?? [],
        tip: ex?.tip[locale] ?? null,
        english: false,
      });
      return;
    }
    if (e.source === 'custom') {
      const list = (e.instructions ?? '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      this.steps.set({ list, tip: null, english: false });
      return;
    }
    try {
      const ex = await this.library.byId(e.id);
      const s = ex ? await this.library.steps(ex) : { en: [] };
      const own = locale === 'es' ? s.es : s.en;
      if (id === this.request)
        this.steps.set({ list: own ?? s.en, tip: null, english: !own && s.en.length > 0 });
    } catch {
      if (id === this.request) this.stepsError.set(true);
    }
  }
}
