import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { ExerciseIndexService } from './exercise-index.service';
import { exerciseKey } from './session-logic';
import { LastTime, SessionExercise, SessionsService, TrainingSession } from './sessions.service';
import { progression, type Progression } from './training-calc';
import { TrainingPlan, TrainingService } from './training.service';

interface Suggestion {
  itemId: string;
  text: string;
  body: { weightKg: number } | { repsMin: number; repsMax: number | null } | { seconds: number };
}

/**
 * Debajo de la ficha de una sesión: sus récords, las calorías (o cómo tenerlas) y "Para la próxima vez", la
 * sugerencia de subir peso o repeticiones en el plan cuando se llegó al tope dos sesiones seguidas.
 */
@Component({
  selector: 'oh-session-insights',
  imports: [TPipe, RouterLink],
  template: `
    @if (records().length) {
      <section class="oh-panel records" aria-labelledby="records-title">
        <h2 id="records-title">🏆 {{ 'wellness.training.records.title' | t }}</h2>
        <ul>
          @for (r of records(); track $index) {
            <li>{{ r }}</li>
          }
        </ul>
      </section>
    }
    @if (suggestions().length) {
      <section class="oh-panel next" aria-labelledby="next-title">
        <h2 id="next-title">{{ 'wellness.training.insights.nextTitle' | t }}</h2>
        <p class="oh-muted">{{ 'wellness.training.insights.nextIntro' | t }}</p>
        <ul>
          @for (x of suggestions(); track x.itemId) {
            <li>
              <span>{{ x.text }}</span>
              <button
                type="button"
                class="oh-btn oh-btn--tonal"
                [disabled]="busy()"
                (click)="apply(x)"
              >
                {{ 'wellness.training.insights.apply' | t }}
              </button>
            </li>
          }
        </ul>
      </section>
    }
    @if (session().kcal === null) {
      <p class="oh-muted kcal-hint">
        {{ 'wellness.training.insights.kcalNoWeight' | t }}
        <a routerLink="/bienestar">{{ 'wellness.training.insights.kcalProfile' | t }}</a>
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    h2 {
      font-size: 1.0625rem;
      margin: 0 0 6px;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 8px;
    }
    .records {
      border-left: 4px solid var(--oh-secondary);
    }
    .next li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .next p {
      margin: 0 0 8px;
    }
    .kcal-hint {
      margin: 0;
      font-size: 0.875rem;
    }
  `,
})
export class SessionInsightsComponent {
  readonly session = input.required<TrainingSession>();
  readonly units = input.required<Units>();

  private readonly training = inject(TrainingService);
  private readonly sessions = inject(SessionsService);
  private readonly index = inject(ExerciseIndexService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);

  private readonly plan = signal<TrainingPlan | null>(null);
  private readonly prev = signal<LastTime>({});
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      const s = this.session();
      untracked(() => void this.load(s));
    });
  }

  private async load(s: TrainingSession): Promise<void> {
    if (!s.planId) {
      this.plan.set(null);
      return;
    }
    const [list, last] = await Promise.all([
      this.training.list().catch(() => null),
      this.sessions.last(s.exercises.map(exerciseKey), s.id),
    ]);
    this.plan.set(list?.plans.find((p) => p.id === s.planId) ?? null);
    this.prev.set(last);
  }

  private name(e: SessionExercise): string {
    return (
      this.index.find(e.source, e.exerciseId)?.name[this.i18n.locale()] ??
      this.i18n.t('wellness.training.edit.deleted')
    );
  }

  private weight(kg: number): string {
    return `${formatNumber(weightIn(kg, this.units()), this.i18n.locale(), 1)} ${weightUnit(this.units())}`;
  }

  protected readonly records = computed(() => {
    const s = this.session();
    return (s.records ?? []).map((r) => {
      const e = s.exercises.find((x) => x.id === r.exerciseId);
      const value =
        r.kind === 'reps'
          ? String(r.value)
          : r.kind === 'seconds'
            ? `${r.value} s`
            : this.weight(r.value);
      return `${e ? this.name(e) : ''}: ${this.i18n.t(`wellness.training.records.${r.kind}`, { value })}`;
    });
  });

  protected readonly suggestions = computed<Suggestion[]>(() => {
    const s = this.session();
    const items = this.plan()?.routines.flatMap((r) => r.items) ?? [];
    return s.exercises.flatMap((e) => {
      const item = items.find((i) => i.id === e.planItemId);
      const prev = this.prev()[exerciseKey(e)];
      if (!item || item.kind !== 'strength') return [];
      // Por repeticiones hace falta la sesión anterior; por tiempo basta con esta
      if (!item.seconds && (!prev || prev.date > s.date)) return [];
      const p = progression(
        {
          sets: e.targetSets ?? item.sets,
          repsMin: item.repsMin,
          repsMax: item.repsMax,
          seconds: item.seconds,
        },
        e.sets,
        prev?.sets ?? [],
        { exerciseId: e.exerciseId, imperial: this.units() === 'imperial' },
      );
      // Ya aplicada: el plan tiene ese peso (o esos segundos) o más
      if (!p || (p.kind === 'weight' && (item.weightKg ?? 0) >= p.weightKg)) return [];
      if (p.kind === 'seconds' && (item.seconds ?? 0) >= p.seconds) return [];
      return [{ itemId: item.id, text: this.text(e, p), body: bodyOf(p) }];
    });
  });

  private text(e: SessionExercise, p: Progression): string {
    if (p.kind === 'seconds')
      return this.i18n.t('wellness.training.insights.nextSeconds', {
        name: this.name(e),
        seconds: p.seconds,
      });
    return p.kind === 'weight'
      ? this.i18n.t('wellness.training.insights.nextWeight', {
          name: this.name(e),
          weight: this.weight(p.weightKg),
        })
      : this.i18n.t('wellness.training.insights.nextReps', {
          name: this.name(e),
          reps: p.repsMax ? `${p.repsMin}-${p.repsMax}` : String(p.repsMin),
        });
  }

  protected async apply(x: Suggestion): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    this.busy.set(true);
    try {
      this.plan.set(await this.training.progress(plan.id, x.itemId, x.body));
      this.toast.show(this.i18n.t('wellness.training.insights.applied'));
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}

const bodyOf = (p: Progression): Suggestion['body'] =>
  p.kind === 'weight'
    ? { weightKg: p.weightKg }
    : p.kind === 'seconds'
      ? { seconds: p.seconds }
      : { repsMin: p.repsMin, repsMax: p.repsMax };
