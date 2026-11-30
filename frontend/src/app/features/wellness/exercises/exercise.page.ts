import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { EXERCISES, exerciseById } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import { MuscleMapComponent } from './muscle-map.component';
import { Muscle } from './muscles';

/**
 * Ficha de un ejercicio: dibujo animado o paso a paso, mapa muscular, pasos, consejo y equipo.
 * /bienestar/ejercicios/:id
 */
@Component({
  selector: 'oh-exercise-page',
  imports: [RouterLink, TPipe, ExerciseFigureComponent, MuscleMapComponent],
  template: `
    <a class="back" routerLink="/bienestar/ejercicios">← {{ 'wellness.exercises.back' | t }}</a>

    @if (exercise(); as ex) {
      <article class="page">
        <header class="head">
          <h1>{{ ex.name[locale()] }}</h1>
          <ul class="tags">
            <li>
              {{
                (ex.level === 'beginner'
                  ? 'wellness.exercises.beginner'
                  : 'wellness.exercises.intermediate'
                ) | t
              }}
            </li>
            @for (e of ex.equipment; track e) {
              <li>{{ equipmentName(e) }}</li>
            }
          </ul>
        </header>

        <section class="oh-panel figure" aria-labelledby="ex-figure">
          <div class="figure-head">
            <h2 id="ex-figure" class="oh-sr-only">{{ ex.name[locale()] }}</h2>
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
          </div>
          <oh-exercise-figure [drawing]="ex.drawing" [mode]="mode()" [label]="ex.name[locale()]" />
        </section>

        <section class="oh-panel how" aria-labelledby="ex-how">
          <h2 id="ex-how">{{ 'wellness.exercises.how' | t }}</h2>
          <ol>
            @for (s of ex.steps[locale()]; track $index) {
              <li>{{ s }}</li>
            }
          </ol>
          <p class="tip">
            <strong>{{ 'wellness.exercises.tip' | t }}</strong> {{ ex.tip[locale()] }}
          </p>
        </section>

        <section class="oh-panel muscles" aria-labelledby="ex-muscles">
          <h2 id="ex-muscles">{{ 'wellness.exercises.muscles' | t }}</h2>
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

        <nav class="pager" [attr.aria-label]="'wellness.exercises.more' | t">
          @if (neighbors().prev; as p) {
            <a [routerLink]="['/bienestar/ejercicios', p.id]">← {{ p.name[locale()] }}</a>
          } @else {
            <span></span>
          }
          @if (neighbors().next; as n) {
            <a [routerLink]="['/bienestar/ejercicios', n.id]">{{ n.name[locale()] }} →</a>
          }
        </nav>
      </article>
    } @else {
      <p class="oh-alert is-error" role="alert">{{ 'wellness.exercises.notFound' | t }}</p>
    }
  `,
  styleUrl: './exercise.page.scss',
})
export class ExercisePage {
  /** :id de la ruta (withComponentInputBinding) */
  readonly id = input<string>('');

  private readonly i18n = inject(I18n);
  protected readonly locale = this.i18n.locale;
  protected readonly mode = signal<'anim' | 'steps'>('anim');

  protected readonly exercise = computed(() => exerciseById(this.id()));
  protected readonly neighbors = computed(() => {
    const i = EXERCISES.findIndex((e) => e.id === this.id());
    return { prev: EXERCISES[i - 1] ?? null, next: i >= 0 ? (EXERCISES[i + 1] ?? null) : null };
  });

  constructor() {
    // Al abrir una ficha (desde la lista o con anterior/siguiente) se empieza arriba, con el dibujo a la vista
    effect(() => {
      this.id();
      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    });
  }

  protected names(list: Muscle[]): string {
    return list.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', ');
  }

  protected equipmentName(e: string): string {
    return this.i18n.t(`wellness.equipment.${e as 'bodyweight'}`);
  }
}
