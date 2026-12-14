import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';
import { openModal } from '../../../shared/modal';
import type { CustomExercise } from '../exercises/custom-exercises.service';
import { CustomExerciseEditPage } from '../exercises/custom-exercise-edit.page';

/**
 * Crear un ejercicio propio sin salir del editor del plan (lo que no se ha guardado no se pierde):
 * el mismo formulario de /bienestar/ejercicios/nuevo dentro de una ventana.
 */
@Component({
  selector: 'oh-create-exercise-dialog',
  imports: [TPipe, CustomExerciseEditPage],
  template: `
    <dialog #dialog aria-labelledby="create-ex-title" (close)="closed()">
      <div class="head">
        <h2 id="create-ex-title">{{ 'wellness.custom.createTitle' | t }}</h2>
        <button type="button" class="oh-btn oh-btn--text" (click)="dialog.close()">
          {{ 'wellness.training.picker.close' | t }}
        </button>
      </div>
      @if (shown()) {
        <div class="body">
          <oh-custom-exercise-edit-page
            [embedded]="true"
            [initialName]="name()"
            (saved)="done($event)"
          />
        </div>
      }
    </dialog>
  `,
  styles: `
    dialog {
      width: min(94vw, 720px);
      height: min(90vh, 900px);
      padding: 18px;
      border: 0;
      border-radius: var(--oh-radius-lg);
      background: var(--oh-surface);
      color: var(--oh-text);
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);

      &[open] {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      @media (max-width: 599px) {
        width: 100vw;
        max-width: 100vw;
        height: 92vh;
        margin: auto 0 0;
        border-radius: var(--oh-radius-lg) var(--oh-radius-lg) 0 0;
        padding: 16px 14px calc(12px + env(safe-area-inset-bottom));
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
      flex: 1;
      overflow-y: auto;
    }
  `,
})
export class CreateExerciseDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  /** El formulario se crea cada vez que se abre (empieza vacío) */
  protected readonly shown = signal(false);
  protected readonly name = signal('');
  private created: CustomExercise | null = null;
  private resolve: ((ex: CustomExercise | null) => void) | null = null;

  /** Abre la ventana; devuelve el ejercicio creado, o null si se cerró sin guardar */
  open(name = ''): Promise<CustomExercise | null> {
    this.resolve?.(null);
    this.created = null;
    this.name.set(name);
    this.shown.set(true);
    openModal(this.dialog().nativeElement);
    return new Promise((r) => (this.resolve = r));
  }

  protected done(ex: CustomExercise): void {
    this.created = ex;
    this.dialog().nativeElement.close();
  }

  protected closed(): void {
    this.shown.set(false);
    this.resolve?.(this.created);
    this.resolve = null;
  }
}
