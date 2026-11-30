import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { WellnessNavComponent } from '../wellness-nav.component';
import { EXERCISES, Exercise } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import { EQUIPMENT, EquipmentId, MUSCLES, Muscle, fold } from './muscles';

/**
 * Catálogo de ejercicios dibujados: búsqueda (sin tildes, por nombre o músculo) y filtros por
 * grupo muscular y equipo. Los filtros quedan en la dirección (?musculo=&equipo=) para volver igual.
 * /bienestar/ejercicios
 */
@Component({
  selector: 'oh-exercises-page',
  imports: [RouterLink, TPipe, WellnessNavComponent, ExerciseFigureComponent],
  template: `
    <div class="page">
      <header class="head">
        <h1>{{ 'wellness.title' | t }}</h1>
        <oh-wellness-nav />
      </header>

      <p class="intro">{{ 'wellness.exercises.intro' | t }}</p>

      <div class="filters">
        <label class="search">
          <span class="oh-sr-only">{{ 'wellness.exercises.search' | t }}</span>
          <input
            class="oh-input"
            type="search"
            autocomplete="off"
            [placeholder]="'wellness.exercises.searchPlaceholder' | t"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
          />
        </label>
        <label>
          <span class="oh-sr-only">{{ 'wellness.exercises.muscle' | t }}</span>
          <select class="oh-input" (change)="setMuscle($any($event.target).value)">
            <option value="" [selected]="!muscle()">
              {{ 'wellness.exercises.allMuscles' | t }}
            </option>
            @for (m of muscles; track m) {
              <option [value]="m" [selected]="muscle() === m">{{ muscleName(m) }}</option>
            }
          </select>
        </label>
      </div>
      <div class="chips" role="group" [attr.aria-label]="'wellness.exercises.equipment' | t">
        @for (e of equipment; track e) {
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="gear() === e"
            (click)="setGear(gear() === e ? null : e)"
          >
            {{ equipmentName(e) }}
          </button>
        }
      </div>

      <p class="count" role="status">{{ 'wellness.exercises.count' | t: { n: shown().length } }}</p>

      @if (shown().length) {
        <ul class="grid">
          @for (ex of shown(); track ex.id) {
            <li>
              <a class="card" [routerLink]="['/bienestar/ejercicios', ex.id]">
                <oh-exercise-figure
                  [drawing]="ex.drawing"
                  mode="still"
                  [thumb]="true"
                  [label]="name(ex)"
                />
                <strong>{{ name(ex) }}</strong>
                <span class="muscles">{{ musclesOf(ex) }}</span>
              </a>
            </li>
          }
        </ul>
      } @else {
        <div class="none">
          <p>{{ 'wellness.exercises.none' | t }}</p>
          <button type="button" class="oh-btn oh-btn--tonal" (click)="clear()">
            {{ 'wellness.exercises.clear' | t }}
          </button>
        </div>
      }
    </div>
  `,
  styleUrl: './exercises.page.scss',
})
export class ExercisesPage {
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly muscles = MUSCLES;
  protected readonly equipment = EQUIPMENT;
  protected readonly query = signal('');
  protected readonly muscle = signal<Muscle | null>(this.param('musculo', MUSCLES));
  protected readonly gear = signal<EquipmentId | null>(this.param('equipo', EQUIPMENT));

  protected readonly shown = computed(() => {
    const q = fold(this.query().trim());
    const m = this.muscle();
    const g = this.gear();
    return EXERCISES.filter(
      (ex) =>
        (!m || ex.primary.includes(m) || ex.secondary.includes(m)) &&
        (!g || ex.equipment.includes(g)) &&
        (!q || fold(`${this.name(ex)} ${this.musclesOf(ex)}`).includes(q)),
    ).sort((a, b) => {
      // Con un músculo elegido, primero donde es el principal
      if (!m) return 0;
      return Number(b.primary.includes(m)) - Number(a.primary.includes(m));
    });
  });

  private param<T extends string>(key: string, valid: readonly T[]): T | null {
    const v = this.route.snapshot.queryParamMap.get(key);
    return v && (valid as readonly string[]).includes(v) ? (v as T) : null;
  }

  protected setMuscle(value: string): void {
    this.muscle.set((value || null) as Muscle | null);
    this.sync();
  }

  protected setGear(value: EquipmentId | null): void {
    this.gear.set(value);
    this.sync();
  }

  protected clear(): void {
    this.query.set('');
    this.muscle.set(null);
    this.gear.set(null);
    this.sync();
  }

  private sync(): void {
    void this.router.navigate([], {
      queryParams: { musculo: this.muscle(), equipo: this.gear() },
      replaceUrl: true,
    });
  }

  protected name(ex: Exercise): string {
    return ex.name[this.i18n.locale()];
  }

  protected muscleName(m: Muscle): string {
    return this.i18n.t(`wellness.muscles.${m}`);
  }

  protected equipmentName(e: EquipmentId): string {
    return this.i18n.t(`wellness.equipment.${e}`);
  }

  protected musclesOf(ex: Exercise): string {
    return ex.primary.map((m) => this.muscleName(m)).join(', ');
  }
}
