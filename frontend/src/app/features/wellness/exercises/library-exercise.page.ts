import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  ExerciseLibraryService,
  LibraryExercise,
  LibrarySteps,
  libraryPhoto,
} from './exercise-library.service';
import { MuscleMapComponent } from './muscle-map.component';
import { EquipmentId, Muscle } from './muscles';

/** Cada cuánto cambia de foto la vista animada */
const FRAME_MS = 1100;

/**
 * Ficha de un ejercicio de la biblioteca (Free Exercise DB): fotos de inicio y final (alternándose o lado a lado),
 * pasos en español cuando están traducidos (si no, en inglés con aviso), mapa muscular y etiquetas.
 * /bienestar/ejercicios/biblioteca/:libId
 */
@Component({
  selector: 'oh-library-exercise-page',
  imports: [RouterLink, TPipe, MuscleMapComponent],
  template: `
    <a class="back" routerLink="/bienestar/ejercicios" [queryParams]="backParams">
      ← {{ 'wellness.library.back' | t }}
    </a>

    @if (state() === 'loading') {
      <p role="status">{{ 'common.loading' | t }}</p>
    } @else if (state() === 'error') {
      <p class="oh-alert is-error" role="alert">{{ 'wellness.library.loadError' | t }}</p>
    } @else if (exercise(); as ex) {
      <article class="page">
        <header class="head">
          <h1>{{ ex.name[locale()] }}</h1>
          @if (locale() === 'es') {
            <p class="original" lang="en">
              {{ 'wellness.library.originalName' | t: { name: ex.name.en } }}
            </p>
          }
          <ul class="tags">
            <li>{{ levelName(ex) }}</li>
            <li>{{ categoryName(ex) }}</li>
            @for (e of ex.equipment; track e) {
              <li>{{ equipmentName(e) }}</li>
            }
          </ul>
        </header>

        <section class="oh-panel photos" aria-labelledby="lib-photos">
          <div class="photos-head">
            <h2 id="lib-photos" class="oh-sr-only">{{ 'wellness.library.photos' | t }}</h2>
            @if (photos().length === 2) {
              <div class="seg" role="group">
                <button
                  type="button"
                  [attr.aria-pressed]="mode() === 'anim'"
                  (click)="mode.set('anim')"
                >
                  {{ 'wellness.exercises.animated' | t }}
                </button>
                <button
                  type="button"
                  [attr.aria-pressed]="mode() === 'steps'"
                  (click)="mode.set('steps')"
                >
                  {{ 'wellness.exercises.steps' | t }}
                </button>
              </div>
            }
          </div>

          @if (!photos().length) {
            <p class="no-photos">{{ 'wellness.library.noPhotos' | t }}</p>
          } @else if (photoError()) {
            <p class="no-photos">{{ 'wellness.library.photoError' | t }}</p>
          } @else if (mode() === 'anim' && photos().length === 2) {
            <div class="frames" [attr.data-frame]="frame()">
              @for (p of photos(); track p.src) {
                <img
                  [src]="p.src"
                  [alt]="p.alt"
                  [class.on]="frame() === $index"
                  [attr.aria-hidden]="frame() !== $index"
                  width="600"
                  height="400"
                  decoding="async"
                  crossorigin="anonymous"
                  (error)="photoError.set(true)"
                />
              }
            </div>
          } @else {
            <div class="pair">
              @for (p of photos(); track p.src) {
                <figure>
                  <img
                    [src]="p.src"
                    [alt]="p.alt"
                    width="600"
                    height="400"
                    loading="lazy"
                    decoding="async"
                    crossorigin="anonymous"
                    (error)="photoError.set(true)"
                  />
                  <figcaption>{{ p.caption }}</figcaption>
                </figure>
              }
            </div>
          }
        </section>

        <section class="oh-panel how" aria-labelledby="lib-how">
          <h2 id="lib-how">{{ 'wellness.exercises.how' | t }}</h2>
          @if (stepsState() === 'error') {
            <p class="oh-alert is-error" role="alert">{{ 'wellness.library.stepsError' | t }}</p>
          } @else if (stepsState() === 'loading') {
            <p role="status">{{ 'common.loading' | t }}</p>
          } @else {
            @if (englishOnly()) {
              <p class="notice">{{ 'wellness.library.englishOnly' | t }}</p>
            }
            <ol [attr.lang]="englishOnly() ? 'en' : null">
              @for (s of stepList(); track $index) {
                <li>{{ s }}</li>
              }
            </ol>
          }
        </section>

        <section class="oh-panel muscles" aria-labelledby="lib-muscles">
          <h2 id="lib-muscles">{{ 'wellness.exercises.muscles' | t }}</h2>
          <oh-muscle-map [primary]="ex.primary" [secondary]="ex.secondary" />
          <dl>
            <div>
              <dt>{{ 'wellness.exercises.primary' | t }}</dt>
              <dd>{{ names(ex.primary) }}</dd>
            </div>
            @if (ex.secondary.length) {
              <div>
                <dt>{{ 'wellness.exercises.secondary' | t }}</dt>
                <dd>{{ names(ex.secondary) }}</dd>
              </div>
            }
          </dl>
        </section>

        <p class="credit">
          {{ 'wellness.library.attribution' | t }}
          <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">
            {{ 'wellness.library.sourceLink' | t }}
          </a>
        </p>
      </article>
    } @else {
      <p class="oh-alert is-error" role="alert">{{ 'wellness.exercises.notFound' | t }}</p>
    }
  `,
  styleUrls: ['./exercise.page.scss', './library-exercise.page.scss'],
})
export class LibraryExercisePage {
  /** :libId de la ruta (withComponentInputBinding) */
  readonly libId = input<string>('');

  private readonly i18n = inject(I18n);
  private readonly library = inject(ExerciseLibraryService);
  protected readonly locale = this.i18n.locale;
  /** La vista y los filtros del catálogo, para volver igual */
  protected readonly backParams = {
    fuente: 'biblioteca',
    ...inject(ActivatedRoute).snapshot.queryParams,
  };

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly exercise = signal<LibraryExercise | null>(null);
  private readonly imageBase = signal('');
  private readonly steps = signal<LibrarySteps | null>(null);
  protected readonly stepsState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly photoError = signal(false);

  private readonly reducedMotion =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  protected readonly mode = signal<'anim' | 'steps'>(this.reducedMotion ? 'steps' : 'anim');
  protected readonly frame = signal(0);

  protected readonly photos = computed(() => {
    const ex = this.exercise();
    if (!ex) return [];
    const name = ex.name[this.locale()];
    return [0, 1]
      .map((n) => libraryPhoto(this.imageBase(), ex, n))
      .filter((src): src is string => !!src)
      .map((src, n) => {
        const caption = this.i18n.t(n === 0 ? 'wellness.library.start' : 'wellness.library.end');
        return {
          src,
          caption,
          alt: this.i18n.t('wellness.library.photoAlt', { name, pos: caption.toLowerCase() }),
        };
      });
  });

  /** En español sin traducción: los pasos en inglés con aviso */
  protected readonly englishOnly = computed(() => this.locale() === 'es' && !this.steps()?.es);
  protected readonly stepList = computed(() => {
    const s = this.steps();
    if (!s) return [];
    return this.locale() === 'es' && s.es ? s.es : s.en;
  });

  constructor() {
    effect(() => {
      const id = this.libId();
      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
      void this.open(id);
    });

    // Vista animada: alterna inicio y final
    effect((onCleanup) => {
      if (this.mode() !== 'anim' || this.photos().length < 2) return;
      const timer = setInterval(() => this.frame.update((f) => 1 - f), FRAME_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  private async open(id: string): Promise<void> {
    this.state.set('loading');
    this.steps.set(null);
    this.stepsState.set('loading');
    this.photoError.set(false);
    this.frame.set(0);
    try {
      const data = await this.library.load();
      this.imageBase.set(data.imageBase);
      const ex = data.exercises.find((e) => e.id === id) ?? null;
      this.exercise.set(ex);
      this.state.set('ready');
      if (!ex) return;
      try {
        this.steps.set(await this.library.steps(ex));
        this.stepsState.set('ready');
      } catch {
        this.stepsState.set('error');
      }
    } catch {
      this.state.set('error');
    }
  }

  protected levelName(ex: LibraryExercise): string {
    return ex.level === 'expert'
      ? this.i18n.t('wellness.library.expert')
      : this.i18n.t(`wellness.exercises.${ex.level}`);
  }

  protected categoryName(ex: LibraryExercise): string {
    return this.i18n.t(`wellness.library.categories.${ex.category}`);
  }

  protected equipmentName(e: EquipmentId): string {
    return this.i18n.t(`wellness.equipment.${e}`);
  }

  protected names(list: Muscle[]): string {
    return list.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', ');
  }
}
