import { Component, input } from '@angular/core';
import { ExerciseFigureComponent } from '../exercises/exercise-figure.component';
import { MuscleMapComponent } from '../exercises/muscle-map.component';
import type { ExerciseEntry } from './exercise-index.service';

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Un ejercicio en movimiento: el dibujo animado, las dos fotos de la biblioteca alternándose
 * o, sin dibujo ni fotos (propio sin dibujo de referencia), el mapa muscular.
 * Chico (miniatura): con "reducir movimiento" queda quieto. Grande (vista previa): el dibujo muestra
 * los pasos y las fotos van lado a lado.
 */
@Component({
  selector: 'oh-exercise-thumb',
  imports: [ExerciseFigureComponent, MuscleMapComponent],
  host: { '[class.large]': 'large()' },
  template: `
    @if (entry(); as e) {
      @if (e.photo) {
        <span class="photos" [class.pair]="!!e.photoEnd">
          <img
            [src]="e.photo"
            alt=""
            width="600"
            height="400"
            loading="lazy"
            decoding="async"
            crossorigin="anonymous"
          />
          @if (e.photoEnd) {
            <img
              class="end"
              [src]="e.photoEnd"
              alt=""
              width="600"
              height="400"
              loading="lazy"
              decoding="async"
              crossorigin="anonymous"
            />
          }
        </span>
      } @else if (e.drawing) {
        <oh-exercise-figure
          [drawing]="e.drawing"
          [mode]="large() || !reduced ? 'anim' : 'still'"
          [label]="''"
        />
      } @else {
        <oh-muscle-map [primary]="e.primary" [secondary]="e.secondary" [compact]="true" />
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
    }

    oh-exercise-figure,
    oh-muscle-map {
      width: 100%;
      max-height: 100%;
    }

    .photos {
      display: grid;
      width: 100%;
      height: 100%;
    }

    img {
      grid-area: 1 / 1;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .end {
      animation: swap 2.2s infinite;
    }

    :host(.large) .photos {
      aspect-ratio: 3 / 2;
    }

    :host(.large) img {
      object-fit: contain;
    }

    :host(.large) oh-exercise-figure {
      max-width: 300px;
    }

    @keyframes swap {
      0%,
      45% {
        opacity: 0;
      }
      50%,
      95% {
        opacity: 1;
      }
      100% {
        opacity: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .end {
        display: none;
      }

      :host(.large) .pair {
        grid-template-columns: 1fr 1fr;
        gap: 6px;
      }

      :host(.large) .end {
        display: block;
        grid-area: auto;
        animation: none;
      }

      :host(.large) .pair img:first-child {
        grid-area: auto;
      }
    }
  `,
})
export class ExerciseThumbComponent {
  readonly entry = input<ExerciseEntry | null | undefined>(null);
  /** Vista previa (grande) en lugar de miniatura */
  readonly large = input(false);

  protected readonly reduced = reducedMotion();
}
