import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { WellnessNavComponent } from '../wellness-nav.component';
import { CustomExercise, CustomExercisesService } from './custom-exercises.service';
import { EXERCISES, exerciseById } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import type { Drawing } from './figure-engine';
import { MuscleMapComponent } from './muscle-map.component';
import { EQUIPMENT, EquipmentId, MUSCLES, Muscle, fold } from './muscles';

/** Una tarjeta del catálogo: un ejercicio dibujado o uno propio (mío o de alguien de mis grupos) */
interface Card {
  key: string;
  link: string[];
  name: string;
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
  drawing: Drawing | null;
  /** Solo los propios: "Tuyo" o el apodo de quien lo compartió */
  owner: string | null;
}

/**
 * Catálogo de ejercicios: los dibujados y los propios. Búsqueda (sin tildes, por nombre o músculo),
 * filtros por grupo muscular, equipo y "Propios". Los filtros quedan en la dirección para volver igual.
 * /bienestar/ejercicios
 */
@Component({
  selector: 'oh-exercises-page',
  imports: [RouterLink, TPipe, WellnessNavComponent, ExerciseFigureComponent, MuscleMapComponent],
  template: `
    <div class="page">
      <header class="head">
        <h1>{{ 'wellness.title' | t }}</h1>
        <oh-wellness-nav />
      </header>

      <div class="top">
        <p class="intro">{{ 'wellness.exercises.intro' | t }}</p>
        @if (!offline()) {
          <a class="oh-btn oh-btn--tonal" routerLink="/bienestar/ejercicios/nuevo">
            {{ 'wellness.custom.create' | t }}
          </a>
        }
      </div>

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
        <button
          type="button"
          class="chip own"
          [attr.aria-pressed]="onlyCustom()"
          (click)="setOnlyCustom(!onlyCustom())"
        >
          {{ 'wellness.custom.filter' | t }}
        </button>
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
          @for (c of shown(); track c.key) {
            <li>
              <a class="card" [routerLink]="c.link">
                @if (c.drawing) {
                  <oh-exercise-figure
                    [drawing]="c.drawing"
                    mode="still"
                    [thumb]="true"
                    [label]="c.name"
                  />
                } @else {
                  <oh-muscle-map [primary]="c.primary" [secondary]="c.secondary" [compact]="true" />
                }
                <strong>{{ c.name }}</strong>
                <span class="muscles">{{ musclesOf(c.primary) }}</span>
                @if (c.owner) {
                  <span class="owner">{{ c.owner }}</span>
                }
              </a>
            </li>
          }
        </ul>
      } @else {
        <div class="none">
          <p>
            {{
              (onlyCustom() && !custom().length
                ? 'wellness.custom.empty'
                : 'wellness.exercises.none'
              ) | t
            }}
          </p>
          @if (onlyCustom() && !custom().length) {
            <a class="oh-btn oh-btn--tonal" routerLink="/bienestar/ejercicios/nuevo">
              {{ 'wellness.custom.create' | t }}
            </a>
          } @else {
            <button type="button" class="oh-btn oh-btn--tonal" (click)="clear()">
              {{ 'wellness.exercises.clear' | t }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './exercises.page.scss',
})
export class ExercisesPage implements OnInit {
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly customService = inject(CustomExercisesService);

  protected readonly muscles = MUSCLES;
  protected readonly equipment = EQUIPMENT;
  protected readonly query = signal('');
  protected readonly muscle = signal<Muscle | null>(this.param('musculo', MUSCLES));
  protected readonly gear = signal<EquipmentId | null>(this.param('equipo', EQUIPMENT));
  protected readonly onlyCustom = signal(this.route.snapshot.queryParamMap.get('propios') === '1');
  protected readonly custom = signal<CustomExercise[]>([]);
  protected readonly offline = signal(false);

  private readonly cards = computed<Card[]>(() => {
    const locale = this.i18n.locale();
    const own: Card[] = this.custom().map((c) => ({
      key: `c:${c.id}`,
      link: ['/bienestar/ejercicios/propio', c.id],
      name: c.name,
      primary: c.primary,
      secondary: c.secondary,
      equipment: c.equipment,
      drawing: c.figureId ? (exerciseById(c.figureId)?.drawing ?? null) : null,
      owner: c.mine ? this.i18n.t('wellness.custom.yours') : c.owner.nickname,
    }));
    const drawn: Card[] = EXERCISES.map((e) => ({
      key: e.id,
      link: ['/bienestar/ejercicios', e.id],
      name: e.name[locale],
      primary: e.primary,
      secondary: e.secondary,
      equipment: e.equipment,
      drawing: e.drawing,
      owner: null,
    }));
    return [...own, ...drawn];
  });

  protected readonly shown = computed(() => {
    const q = fold(this.query().trim());
    const m = this.muscle();
    const g = this.gear();
    const own = this.onlyCustom();
    return this.cards()
      .filter(
        (c) =>
          (!own || c.owner !== null) &&
          (!m || c.primary.includes(m) || c.secondary.includes(m)) &&
          (!g || c.equipment.includes(g)) &&
          (!q || fold(`${c.name} ${this.musclesOf(c.primary)}`).includes(q)),
      )
      .sort((a, b) => {
        // Con un músculo elegido, primero donde es el principal
        if (!m) return 0;
        return Number(b.primary.includes(m)) - Number(a.primary.includes(m));
      });
  });

  async ngOnInit(): Promise<void> {
    try {
      const { exercises, offline } = await this.customService.list();
      this.custom.set(exercises);
      this.offline.set(offline);
    } catch {
      // Sin propios (o sin conexión y sin copia): el catálogo dibujado sigue disponible
      this.offline.set(true);
    }
  }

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

  protected setOnlyCustom(value: boolean): void {
    this.onlyCustom.set(value);
    this.sync();
  }

  protected clear(): void {
    this.query.set('');
    this.muscle.set(null);
    this.gear.set(null);
    this.onlyCustom.set(false);
    this.sync();
  }

  private sync(): void {
    void this.router.navigate([], {
      queryParams: {
        musculo: this.muscle(),
        equipo: this.gear(),
        propios: this.onlyCustom() ? 1 : null,
      },
      replaceUrl: true,
    });
  }

  protected muscleName(m: Muscle): string {
    return this.i18n.t(`wellness.muscles.${m}`);
  }

  protected equipmentName(e: EquipmentId): string {
    return this.i18n.t(`wellness.equipment.${e}`);
  }

  protected musclesOf(list: Muscle[]): string {
    return list.map((m) => this.muscleName(m)).join(', ');
  }
}
