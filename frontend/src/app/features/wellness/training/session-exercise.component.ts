import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { formatNumber, toKg, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { EFFORT_KEY } from './effort';
import { HoldTimerComponent } from './hold-timer.component';
import { blankSet } from './session-logic';
import type { SessionExercise, SessionSet } from './sessions.service';
import { KM_PER_MI, repsText, restText } from './training-format';

/**
 * Las series de un ejercicio de la sesión: al lado de cada una lo que hice la vez pasada en esa serie,
 * peso y repeticiones (o minutos y distancia en cardio), el ✓ de "serie hecha" y, ya hecha, el esfuerzo.
 * Se usa en vivo y en el formulario del historial (sesión pasada o editar).
 */
@Component({
  selector: 'oh-session-exercise',
  imports: [TPipe, HoldTimerComponent],
  template: `
    @let ex = exercise();
    @if (target(); as t) {
      <p class="target oh-muted">{{ t }}</p>
    }

    @if (ex.kind === 'strength') {
      <div class="grid" role="table" [attr.aria-label]="'wellness.training.session.sets' | t">
        <div class="row head" role="row">
          <span role="columnheader">#</span>
          <span role="columnheader">{{ 'wellness.training.session.lastTime' | t }}</span>
          <span role="columnheader">{{
            'wellness.training.session.weight' | t: { unit: unit() }
          }}</span>
          <span role="columnheader">{{
            (timed() ? 'wellness.training.session.seconds' : 'wellness.training.session.reps') | t
          }}</span>
          <span role="columnheader" class="oh-sr-only">{{
            'wellness.training.session.done' | t
          }}</span>
        </div>
        @for (s of ex.sets; track s.id; let n = $index) {
          <div class="row" role="row" [class.done]="s.done">
            <span class="n" role="cell">{{ n + 1 }}</span>
            <span class="last" role="cell">{{ lastText(n) }}</span>
            <input
              role="cell"
              class="oh-input"
              type="number"
              inputmode="decimal"
              min="0"
              step="0.5"
              [attr.aria-label]="'wellness.training.session.weightOf' | t: { n: n + 1 }"
              [value]="weightValue(s)"
              (change)="setWeight(n, $any($event.target).value)"
            />
            @if (timed()) {
              <input
                role="cell"
                class="oh-input"
                type="number"
                inputmode="numeric"
                min="0"
                max="3600"
                [attr.aria-label]="'wellness.training.session.secondsOf' | t: { n: n + 1 }"
                [value]="s.seconds ?? ''"
                (change)="setSeconds(n, $any($event.target).value)"
              />
            } @else {
              <input
                role="cell"
                class="oh-input"
                type="number"
                inputmode="numeric"
                min="0"
                [attr.aria-label]="'wellness.training.session.repsOf' | t: { n: n + 1 }"
                [value]="s.reps ?? ''"
                (change)="setReps(n, $any($event.target).value)"
              />
            }
            <button
              type="button"
              role="cell"
              class="tick"
              [attr.aria-pressed]="s.done"
              [attr.aria-label]="'wellness.training.session.doneOf' | t: { n: n + 1 }"
              (click)="toggle(n)"
            >
              ✓
            </button>
            @if (s.done && showEffort()) {
              <div
                class="effort"
                role="group"
                [attr.aria-label]="'wellness.training.session.effort' | t"
              >
                @for (e of efforts; track e) {
                  <button
                    type="button"
                    [attr.aria-pressed]="s.effort === e"
                    (click)="setEffort(n, e)"
                  >
                    {{ effortName(e) }}
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>
      @if (timed() && live()) {
        @if (running(); as r) {
          <oh-hold-timer
            [seconds]="r.seconds"
            [label]="'wellness.training.session.setN' | t: { n: r.n + 1 }"
            (finished)="held(r.n, $event)"
            (cancel)="running.set(null)"
          />
        } @else if (nextSet(); as next) {
          <button type="button" class="oh-btn oh-btn--filled start" (click)="start(next.n)">
            {{ 'wellness.training.session.startSet' | t: { n: next.n + 1, seconds: next.seconds } }}
          </button>
        }
      }
      <div class="set-actions">
        <button
          type="button"
          class="oh-btn oh-btn--text"
          [disabled]="ex.sets.length >= 30"
          (click)="addSet()"
        >
          + {{ 'wellness.training.session.addSet' | t }}
        </button>
        @if (ex.sets.length > 1) {
          <button type="button" class="oh-btn oh-btn--text" (click)="removeSet()">
            {{ 'wellness.training.session.removeSet' | t }}
          </button>
        }
      </div>
    } @else {
      @let s = ex.sets[0];
      @if (s) {
        <div class="cardio" [class.done]="s.done">
          <label>
            <span>{{ 'wellness.training.edit.minutesLabel' | t }}</span>
            <input
              class="oh-input"
              type="number"
              inputmode="decimal"
              min="0"
              [value]="s.minutes ?? ''"
              (change)="setMinutes($any($event.target).value)"
            />
          </label>
          <label>
            <span>{{ 'wellness.training.edit.distance' | t: { unit: distanceUnit() } }}</span>
            <input
              class="oh-input"
              type="number"
              inputmode="decimal"
              min="0"
              step="0.1"
              [value]="distanceValue(s)"
              (change)="setDistance($any($event.target).value)"
            />
          </label>
          <button
            type="button"
            class="tick"
            [attr.aria-pressed]="s.done"
            [attr.aria-label]="'wellness.training.session.done' | t"
            (click)="toggle(0)"
          >
            ✓
          </button>
        </div>
        @if (lastCardio(); as l) {
          <p class="oh-hint">{{ l }}</p>
        }
      }
    }

    @if (noteEditable()) {
      <label class="note">
        <span>{{ 'wellness.training.session.note' | t }}</span>
        <input
          class="oh-input"
          maxlength="200"
          [placeholder]="'wellness.training.session.notePlaceholder' | t"
          [value]="note()"
          (change)="noteChange.emit($any($event.target).value.trim())"
        />
      </label>
    }
  `,
  styleUrl: './session-exercise.component.scss',
})
export class SessionExerciseComponent {
  readonly exercise = input.required<SessionExercise>();
  /** Series hechas la vez pasada */
  readonly last = input<SessionExercise['sets'] | null>(null);
  readonly units = input<Units>('metric');
  /** En vivo se pide el esfuerzo de cada serie hecha */
  readonly showEffort = input(true);
  readonly note = input('');
  readonly noteEditable = input(true);
  /** En vivo: las series por tiempo se hacen con la cuenta regresiva */
  readonly live = input(false);

  readonly changed = output<SessionExercise>();
  /** Se marcó una serie como hecha (en vivo arranca el descanso) */
  readonly setDone = output<number>();
  readonly noteChange = output<string>();
  /** Empezó una serie por tiempo (en vivo se corta el descanso) */
  readonly holdStarted = output<number>();

  private readonly i18n = inject(I18n);
  protected readonly efforts = [1, 2, 3] as const;
  protected readonly unit = computed(() => weightUnit(this.units()));
  /** Por tiempo: lo dice el plan o alguna serie ya tiene segundos */
  protected readonly timed = computed(() => {
    const e = this.exercise();
    return e.kind === 'strength' && (!!e.targetSeconds || e.sets.some((s) => s.seconds !== null));
  });
  /** La serie por tiempo en curso */
  protected readonly running = signal<{ n: number; seconds: number } | null>(null);
  /** La siguiente serie por hacer, con sus segundos */
  protected readonly nextSet = computed(() => {
    const e = this.exercise();
    const n = e.sets.findIndex((s) => !s.done);
    return n < 0 ? null : { n, seconds: this.secondsOf(n) };
  });

  protected readonly target = computed(() => {
    const e = this.exercise();
    if (e.kind === 'cardio' || !(e.targetRepsMin || e.targetSeconds)) return null;
    return this.i18n.t('wellness.training.session.target', {
      sets: e.targetSets ?? e.sets.length,
      reps: repsText({
        repsMin: e.targetRepsMin,
        repsMax: e.targetRepsMax,
        seconds: e.targetSeconds,
      }),
      rest: restText(e.restS ?? 0),
    });
  });

  protected lastText(n: number): string {
    const l = this.last();
    const p = l?.[n];
    if (!p) return '—';
    const amount =
      p.seconds !== null && p.seconds !== undefined ? `${p.seconds} s` : `${p.reps ?? 0}`;
    return p.weightKg
      ? `${formatNumber(weightIn(p.weightKg, this.units()), this.i18n.locale())} × ${amount}`
      : amount;
  }

  protected lastCardio(): string | null {
    const p = this.last()?.[0];
    if (!p?.minutes) return null;
    const dist = p.distanceKm ? ` · ${this.distanceValue(p)} ${this.distanceUnit()}` : '';
    return this.i18n.t('wellness.training.session.lastCardio', { text: `${p.minutes} min${dist}` });
  }

  protected weightValue(s: SessionSet): string {
    return s.weightKg ? String(weightIn(s.weightKg, this.units())) : '';
  }

  protected distanceUnit(): string {
    return this.units() === 'imperial' ? 'mi' : 'km';
  }

  protected distanceValue(s: SessionSet): string {
    if (!s.distanceKm) return '';
    const v = this.units() === 'imperial' ? s.distanceKm / KM_PER_MI : s.distanceKm;
    return String(Math.round(v * 10) / 10);
  }

  protected effortName(e: 1 | 2 | 3): string {
    return this.i18n.t(`wellness.training.session.efforts.${EFFORT_KEY[e]}`);
  }

  private patch(n: number, p: Partial<SessionSet>): void {
    const e = this.exercise();
    this.changed.emit({ ...e, sets: e.sets.map((s, i) => (i === n ? { ...s, ...p } : s)) });
  }

  protected setWeight(n: number, raw: string): void {
    const v = Number(String(raw).replace(',', '.'));
    this.patch(n, { weightKg: String(raw).trim() && v >= 0 ? toKg(v, this.units()) : null });
  }

  protected setReps(n: number, raw: string): void {
    const v = Math.round(Number(raw));
    this.patch(n, { reps: String(raw).trim() && v >= 0 ? v : null });
  }

  protected setSeconds(n: number, raw: string): void {
    const v = Math.round(Number(raw));
    this.patch(n, { seconds: String(raw).trim() && v >= 0 ? Math.min(3600, v) : null });
  }

  private secondsOf(n: number): number {
    const e = this.exercise();
    return e.sets[n]?.seconds || e.targetSeconds || 30;
  }

  protected start(n: number): void {
    this.running.set({ n, seconds: this.secondsOf(n) });
    this.holdStarted.emit(n);
  }

  /** Terminó (o se paró) la cuenta: se anota lo aguantado y la serie queda hecha */
  protected held(n: number, seconds: number): void {
    this.running.set(null);
    const set = this.exercise().sets[n];
    this.patch(n, { seconds, done: true, effort: set?.effort ?? null });
    this.setDone.emit(n);
  }

  protected setMinutes(raw: string): void {
    const v = Number(String(raw).replace(',', '.'));
    this.patch(0, { minutes: String(raw).trim() && v >= 0 ? Math.round(v * 10) / 10 : null });
  }

  protected setDistance(raw: string): void {
    const v = Number(String(raw).replace(',', '.'));
    const km = this.units() === 'imperial' ? v * KM_PER_MI : v;
    this.patch(0, { distanceKm: String(raw).trim() && v > 0 ? Math.round(km * 100) / 100 : null });
  }

  protected setEffort(n: number, e: 1 | 2 | 3): void {
    this.patch(n, { effort: this.exercise().sets[n]?.effort === e ? null : e });
  }

  protected toggle(n: number): void {
    const done = !this.exercise().sets[n]?.done;
    this.patch(n, { done, effort: done ? (this.exercise().sets[n]?.effort ?? null) : null });
    if (done) this.setDone.emit(n);
  }

  protected addSet(): void {
    const e = this.exercise();
    const prev = e.sets.at(-1);
    this.changed.emit({
      ...e,
      sets: [
        ...e.sets,
        blankSet(() => crypto.randomUUID(), {
          weightKg: prev?.weightKg ?? null,
          reps: prev?.reps ?? null,
          seconds: prev?.seconds ?? null,
        }),
      ],
    });
  }

  protected removeSet(): void {
    const e = this.exercise();
    this.changed.emit({ ...e, sets: e.sets.slice(0, -1) });
  }
}
