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
import { NgTemplateOutlet } from '@angular/common';
import { animatedPose, poseShapes, type Drawing, type Shape } from './figure-engine';

/** Alto del lienzo: se recorta arriba hasta lo más alto que llega la figura (con un margen) */
const BOTTOM = 190;
const MIN_TOP = -55;
const MAX_TOP = 60;

/**
 * Figura de un ejercicio en estilo silueta rellena, con los colores de la paleta de la persona.
 * mode: anim (va y vuelve entre las poses), steps (cada pose numerada) o still (la última pose).
 * La animación se detiene fuera de la pantalla y con "reducir movimiento" se muestran los pasos.
 */
@Component({
  selector: 'oh-exercise-figure',
  host: { '[class.thumb]': 'thumb()' },
  template: `
    @if (shownMode() === 'steps') {
      <ol class="steps" [style.--n]="drawing().poses.length">
        @for (shapes of stepShapes(); track $index) {
          <li>
            <ng-container *ngTemplateOutlet="figure; context: { $implicit: shapes }" />
            <span class="num" aria-hidden="true">{{ $index + 1 }}</span>
          </li>
        }
      </ol>
    } @else {
      <ng-container *ngTemplateOutlet="figure; context: { $implicit: liveShapes() }" />
    }

    <ng-template #figure let-shapes>
      <svg [attr.viewBox]="viewBox()" role="img" [attr.aria-label]="label()">
        @for (s of $any(shapes); track $index) {
          @switch (s.kind) {
            @case ('floor') {
              <line class="floor" x1="0" [attr.y1]="s.y" x2="260" [attr.y2]="s.y" />
            }
            @case ('bench') {
              <line
                class="bench"
                [attr.x1]="s.x"
                [attr.y1]="s.y"
                [attr.x2]="benchEnd(s)[0]"
                [attr.y2]="benchEnd(s)[1]"
              />
            }
            @case ('seg') {
              <g [class.far]="s.far" [class.work]="s.work">
                <line
                  class="edge"
                  [attr.x1]="s.a[0]"
                  [attr.y1]="s.a[1]"
                  [attr.x2]="s.b[0]"
                  [attr.y2]="s.b[1]"
                  [attr.stroke-width]="s.w"
                />
                <line
                  class="fill"
                  [attr.x1]="s.a[0]"
                  [attr.y1]="s.a[1]"
                  [attr.x2]="s.b[0]"
                  [attr.y2]="s.b[1]"
                  [attr.stroke-width]="s.w - 3.5"
                />
              </g>
            }
            @case ('head') {
              <circle class="head" [attr.cx]="s.c[0]" [attr.cy]="s.c[1]" [attr.r]="s.r" />
            }
            @case ('plate') {
              @if (s.ring) {
                <circle class="ring" [attr.cx]="s.c[0]" [attr.cy]="s.c[1]" [attr.r]="s.r" />
                <circle class="gear" [attr.cx]="s.c[0]" [attr.cy]="s.c[1]" r="3" />
              } @else {
                <circle class="gear" [attr.cx]="s.c[0]" [attr.cy]="s.c[1]" [attr.r]="s.r" />
              }
            }
            @case ('disc') {
              <rect
                class="gear"
                [attr.x]="s.c[0] - s.w / 2"
                [attr.y]="s.c[1] - s.h / 2"
                [attr.width]="s.w"
                [attr.height]="s.h"
                rx="2"
              />
            }
            @case ('line') {
              <line
                [class]="s.tone ?? 'bar'"
                [attr.x1]="s.a[0]"
                [attr.y1]="s.a[1]"
                [attr.x2]="s.b[0]"
                [attr.y2]="s.b[1]"
                [attr.stroke-width]="s.w"
              />
            }
            @case ('pad') {
              <circle class="pad" [attr.cx]="s.c[0]" [attr.cy]="s.c[1]" [attr.r]="s.r" />
            }
            @case ('block') {
              <rect
                class="block"
                [attr.x]="s.x"
                [attr.y]="s.y"
                [attr.width]="s.w"
                [attr.height]="s.h"
                rx="3"
              />
            }
          }
        }
      </svg>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
    /* Miniatura de la lista: todas del mismo alto, la figura centrada abajo */
    :host(.thumb) svg {
      height: 128px;
    }
    line {
      stroke-linecap: round;
    }
    .floor {
      stroke: var(--oh-border-strong);
      stroke-width: 1.5;
    }
    .bench {
      stroke: var(--oh-border-strong);
      stroke-width: 9;
    }
    .edge {
      stroke: var(--oh-primary);
    }
    .fill {
      stroke: color-mix(in srgb, var(--oh-primary) 14%, var(--oh-surface));
    }
    .work .edge {
      stroke: var(--oh-secondary);
    }
    .work .fill {
      stroke: color-mix(in srgb, var(--oh-secondary) 22%, var(--oh-surface));
    }
    .far {
      opacity: 0.45;
    }
    .head {
      fill: color-mix(in srgb, var(--oh-primary) 14%, var(--oh-surface));
      stroke: var(--oh-primary);
      stroke-width: 1.75;
    }
    .gear {
      fill: var(--oh-text-muted);
    }
    .ring {
      fill: none;
      stroke: var(--oh-text-muted);
      stroke-width: 4;
    }
    .bar,
    .cable {
      stroke: var(--oh-text-muted);
    }
    .frame {
      stroke: var(--oh-border-strong);
    }
    /* Banda elástica: rojiza, como las de verdad */
    .band {
      stroke: color-mix(in srgb, var(--oh-error) 70%, var(--oh-surface));
    }
    .pad,
    .block {
      fill: var(--oh-border-strong);
    }
    .steps {
      display: grid;
      grid-template-columns: repeat(var(--n), minmax(0, 1fr));
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .steps li {
      display: grid;
      justify-items: center;
      gap: 2px;
    }
    .num {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--oh-primary-soft);
      color: var(--oh-primary);
      font-size: 0.8125rem;
      font-weight: 700;
    }
  `,
  imports: [NgTemplateOutlet],
})
export class ExerciseFigureComponent {
  readonly drawing = input.required<Drawing>();
  readonly mode = input<'anim' | 'steps' | 'still'>('anim');
  readonly label = input('');
  /** Miniatura de alto fijo (catálogo) */
  readonly thumb = input(false);

  private readonly ms = signal(0);
  private readonly reduced = signal(false);
  private visible = true;

  /** Con "reducir movimiento" no se anima: se muestran los pasos */
  protected readonly shownMode = computed(() =>
    this.mode() === 'anim' && this.reduced() ? 'steps' : this.mode(),
  );

  protected readonly stepShapes = computed(() =>
    this.drawing().poses.map((p) => poseShapes(this.drawing(), p).shapes),
  );

  /** El mismo encuadre para todas las poses del ejercicio (la figura no salta al animar) */
  protected readonly viewBox = computed(() => {
    let top = BOTTOM;
    for (const shapes of this.stepShapes()) {
      for (const s of shapes) {
        if (s.kind === 'seg') top = Math.min(top, s.a[1] - s.w, s.b[1] - s.w);
        if (s.kind === 'head' || s.kind === 'plate') top = Math.min(top, s.c[1] - s.r - 4);
        if (s.kind === 'disc') top = Math.min(top, s.c[1] - s.h / 2 - 4);
        if (s.kind === 'line') top = Math.min(top, s.a[1] - 6);
      }
    }
    top = Math.max(MIN_TOP, Math.min(MAX_TOP, Math.floor(top - 10)));
    return `0 ${top} 260 ${BOTTOM - top}`;
  });

  protected readonly liveShapes = computed((): Shape[] => {
    const d = this.drawing();
    if (this.shownMode() === 'still') return poseShapes(d, d.poses.at(-1)!).shapes;
    return poseShapes(d, animatedPose(d.poses, this.ms())).shapes;
  });

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    let frame = 0;
    let observer: IntersectionObserver | undefined;
    afterNextRender(() => {
      this.reduced.set(matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
      if (typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(([e]) => (this.visible = !!e?.isIntersecting));
        observer.observe(host);
      }
      const start = performance.now();
      const tick = (now: number) => {
        if (this.visible && this.shownMode() === 'anim') this.ms.set(Math.max(0, now - start));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    });
  }

  protected benchEnd(s: Extract<Shape, { kind: 'bench' }>): [number, number] {
    const r = (s.incline * Math.PI) / 180;
    return [s.x + Math.cos(r) * s.w, s.y - Math.sin(r) * s.w];
  }
}
