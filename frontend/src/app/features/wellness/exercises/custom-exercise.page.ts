import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { CustomExercise, CustomExercisesService } from './custom-exercises.service';
import { exerciseById } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import { MuscleMapComponent } from './muscle-map.component';
import { Muscle } from './muscles';

/**
 * Ficha de un ejercicio propio: dibujo de referencia (si eligió uno), instrucciones, mapa muscular.
 * Quien lo creó lo edita o lo borra. /bienestar/ejercicios/propio/:customId
 */
@Component({
  selector: 'oh-custom-exercise-page',
  imports: [RouterLink, TPipe, ExerciseFigureComponent, MuscleMapComponent],
  template: `
    <a class="back" routerLink="/bienestar/ejercicios">← {{ 'wellness.exercises.back' | t }}</a>

    @if (exercise(); as ex) {
      <article class="page">
        <header class="head">
          <h1>{{ ex.name }}</h1>
          <ul class="tags">
            <li class="own">
              {{
                ex.mine
                  ? ('wellness.custom.yours' | t)
                  : ('wellness.custom.by' | t: { name: ex.owner.nickname })
              }}
            </li>
            @if (ex.mine && ex.shared) {
              <li>{{ 'wellness.custom.sharedTag' | t }}</li>
            }
            @for (e of ex.equipment; track e) {
              <li>{{ equipmentName(e) }}</li>
            }
          </ul>
          @if (ex.mine) {
            <div class="owner-actions">
              <a
                class="oh-btn oh-btn--outline"
                [routerLink]="['/bienestar/ejercicios/propio', ex.id, 'editar']"
              >
                {{ 'wellness.custom.edit' | t }}
              </a>
              <button
                type="button"
                class="oh-btn oh-btn--text danger"
                [disabled]="busy()"
                (click)="remove(ex)"
              >
                {{ 'wellness.custom.delete' | t }}
              </button>
            </div>
          }
        </header>

        @if (figure(); as f) {
          <section class="oh-panel figure" aria-labelledby="ex-figure">
            <div class="figure-head">
              <h2 id="ex-figure" class="ref">
                {{ 'wellness.custom.reference' | t: { name: f.name[locale()] } }}
              </h2>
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
            <oh-exercise-figure [drawing]="f.drawing" [mode]="mode()" [label]="ex.name" />
          </section>
        }

        <section class="oh-panel how" aria-labelledby="ex-how">
          <h2 id="ex-how">{{ 'wellness.exercises.how' | t }}</h2>
          @if (ex.instructions) {
            <p class="text">{{ ex.instructions }}</p>
          } @else {
            <p class="oh-muted">{{ 'wellness.custom.noInstructions' | t }}</p>
          }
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
      </article>
    } @else if (error(); as e) {
      <p class="oh-alert is-error" role="alert">{{ e }}</p>
    } @else {
      <p class="oh-muted" role="status">{{ 'common.loading' | t }}</p>
    }
  `,
  styleUrls: ['./exercise.page.scss', './custom-exercise.scss'],
})
export class CustomExercisePage {
  readonly customId = input<string>('');

  private readonly service = inject(CustomExercisesService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);
  protected readonly locale = this.i18n.locale;

  protected readonly exercise = signal<CustomExercise | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly mode = signal<'anim' | 'steps'>('anim');
  protected readonly figure = computed(() => {
    const id = this.exercise()?.figureId;
    return id ? exerciseById(id) : null;
  });

  constructor() {
    effect(() => {
      const id = this.customId();
      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
      this.exercise.set(null);
      this.error.set(null);
      this.service.get(id).then(
        (ex) => this.exercise.set(ex),
        (err) => this.error.set(this.i18n.error(toApiError(err).code)),
      );
    });
  }

  protected names(list: Muscle[]): string {
    return list.map((m) => this.i18n.t(`wellness.muscles.${m}`)).join(', ');
  }

  protected equipmentName(e: string): string {
    return this.i18n.t(`wellness.equipment.${e as 'bodyweight'}`);
  }

  protected async remove(ex: CustomExercise): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.custom.deleteTitle', { name: ex.name }),
      message: this.i18n.t('wellness.custom.deleteBody'),
      confirmLabel: this.i18n.t('wellness.custom.delete'),
      cancelLabel: this.i18n.t('wellness.measure.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.service.remove(ex.id);
      this.toast.show(this.i18n.t('wellness.custom.deleted'));
      await this.router.navigateByUrl('/bienestar/ejercicios');
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
      this.busy.set(false);
    }
  }
}
