import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { WellnessNavComponent } from '../wellness-nav.component';
import { CustomExercise, CustomExercisesService } from './custom-exercises.service';
import { EXERCISES, exerciseById } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import { ExerciseLibraryService, LibraryData, libraryPhoto } from './exercise-library.service';
import type { Drawing } from './figure-engine';
import { MuscleMapComponent } from './muscle-map.component';
import { EQUIPMENT, EquipmentId, MUSCLES, Muscle, fold } from './muscles';
import { WellnessTour } from '../tutorial/wellness-tour';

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
  /** Solo la biblioteca: foto de inicio */
  photo: string | null;
  /** Texto extra para buscar (el nombre en el otro idioma) */
  alias: string;
}

/** Tarjetas de la biblioteca que se muestran de una vez ("Ver más" agrega otras tantas) */
const PAGE = 30;

/**
 * Catálogo de ejercicios en dos vistas: dibujados y propios, o la biblioteca de Free Exercise DB (con fotos,
 * se carga al abrirla y se muestra de a poco). Búsqueda (sin tildes, por nombre en los dos idiomas o músculo),
 * filtros por grupo muscular, equipo y "Propios". La vista y los filtros quedan en la dirección para volver igual.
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

      <div class="seg" role="group" [attr.aria-label]="'wellness.library.tabs' | t" data-tour="exercise-sources">
        <button type="button" [attr.aria-pressed]="!library()" (click)="setLibrary(false)">
          {{ 'wellness.library.drawn' | t }}
        </button>
        <button type="button" [attr.aria-pressed]="library()" (click)="setLibrary(true)">
          {{ 'wellness.library.tab' | t }}
        </button>
      </div>
      @if (library()) {
        <p class="lib-intro">{{ 'wellness.library.intro' | t }}</p>
      }

      <div class="filters" data-tour="exercise-filters">
        <label class="search">
          <span class="oh-sr-only">{{ 'wellness.exercises.search' | t }}</span>
          <input
            class="oh-input"
            type="search"
            autocomplete="off"
            [placeholder]="'wellness.exercises.searchPlaceholder' | t"
            [value]="query()"
            (input)="setQuery($any($event.target).value)"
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
        @if (!library()) {
          <button
            type="button"
            class="chip own"
            [attr.aria-pressed]="onlyCustom()"
            (click)="setOnlyCustom(!onlyCustom())"
          >
            {{ 'wellness.custom.filter' | t }}
          </button>
        }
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

      @if (library() && libState() !== 'ready') {
        @if (libState() === 'error') {
          <div class="none" role="alert">
            <p>{{ 'wellness.library.loadError' | t }}</p>
            <button type="button" class="oh-btn oh-btn--tonal" (click)="loadLibrary()">
              {{ 'wellness.library.retry' | t }}
            </button>
          </div>
        } @else {
          <p class="count" role="status">{{ 'wellness.library.loading' | t }}</p>
        }
      } @else {
        <p class="count" role="status">
          {{ 'wellness.exercises.count' | t: { n: shown().length } }}
        </p>

        @if (shown().length) {
          <ul class="grid">
            @for (c of visible(); track c.key) {
              <li>
                <a
                  class="card"
                  [routerLink]="c.link"
                  [queryParams]="c.photo !== null ? backParams() : null"
                >
                  @if (c.photo && !broken().has(c.key)) {
                    <img
                      class="photo"
                      [src]="c.photo"
                      alt=""
                      width="200"
                      height="128"
                      loading="lazy"
                      decoding="async"
                      crossorigin="anonymous"
                      (error)="markBroken(c.key)"
                    />
                  } @else if (c.drawing) {
                    <oh-exercise-figure
                      [drawing]="c.drawing"
                      mode="still"
                      [thumb]="true"
                      [label]="c.name"
                    />
                  } @else {
                    <oh-muscle-map
                      [primary]="c.primary"
                      [secondary]="c.secondary"
                      [compact]="true"
                    />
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
          @if (visible().length < shown().length) {
            <div class="more">
              <span>{{
                'wellness.library.showing' | t: { shown: visible().length, n: shown().length }
              }}</span>
              <button
                type="button"
                class="oh-btn oh-btn--tonal"
                (click)="limit.set(limit() + page)"
              >
                {{ 'wellness.library.more' | t }}
              </button>
            </div>
          }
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
      }
    </div>
  `,
  styleUrl: './exercises.page.scss',
})
export class ExercisesPage implements OnInit {
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly tour = inject(WellnessTour);
  private readonly customService = inject(CustomExercisesService);
  private readonly libraryService = inject(ExerciseLibraryService);

  protected readonly muscles = MUSCLES;
  protected readonly equipment = EQUIPMENT;
  protected readonly query = signal('');
  protected readonly muscle = signal<Muscle | null>(this.param('musculo', MUSCLES));
  protected readonly gear = signal<EquipmentId | null>(this.param('equipo', EQUIPMENT));
  protected readonly onlyCustom = signal(this.route.snapshot.queryParamMap.get('propios') === '1');
  protected readonly custom = signal<CustomExercise[]>([]);
  protected readonly offline = signal(false);
  protected readonly library = signal(
    this.route.snapshot.queryParamMap.get('fuente') === 'biblioteca',
  );
  protected readonly libState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  private readonly libData = signal<LibraryData | null>(null);
  protected readonly page = PAGE;
  protected readonly limit = signal(PAGE);
  /** Fotos que no cargaron (sin conexión y sin copia): se muestra el mapa muscular */
  protected readonly broken = signal<ReadonlySet<string>>(new Set());
  /** Para que la ficha de la biblioteca vuelva a la misma vista y filtros */
  protected readonly backParams = computed(() => this.queryParams());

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
      photo: null,
      alias: '',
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
      photo: null,
      alias: e.name[locale === 'es' ? 'en' : 'es'],
    }));
    return [...own, ...drawn];
  });

  private readonly libCards = computed<Card[]>(() => {
    const data = this.libData();
    if (!data) return [];
    const locale = this.i18n.locale();
    return data.exercises
      .map((e) => ({
        key: `l:${e.id}`,
        link: ['/bienestar/ejercicios/biblioteca', e.id],
        name: e.name[locale],
        primary: e.primary,
        secondary: e.secondary,
        equipment: e.equipment,
        drawing: null,
        owner: null,
        // Sin fotos: cadena vacía, para distinguirla de los dibujados y mostrar el mapa
        photo: libraryPhoto(data.imageBase, e, 0) ?? '',
        alias: e.name[locale === 'es' ? 'en' : 'es'],
      }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  });

  protected readonly shown = computed(() => {
    const q = fold(this.query().trim());
    const m = this.muscle();
    const g = this.gear();
    const own = this.onlyCustom() && !this.library();
    return (this.library() ? this.libCards() : this.cards())
      .filter(
        (c) =>
          (!own || c.owner !== null) &&
          (!m || c.primary.includes(m) || c.secondary.includes(m)) &&
          (!g || c.equipment.includes(g)) &&
          (!q || fold(`${c.name} ${c.alias} ${this.musclesOf(c.primary)}`).includes(q)),
      )
      .sort((a, b) => {
        // Con un músculo elegido, primero donde es el principal
        if (!m) return 0;
        return Number(b.primary.includes(m)) - Number(a.primary.includes(m));
      });
  });

  /** Lo que se dibuja: todo en dibujados y propios; en la biblioteca, de a poco */
  protected readonly visible = computed(() =>
    this.library() ? this.shown().slice(0, this.limit()) : this.shown(),
  );

  async ngOnInit(): Promise<void> {
    // La primera vez en Bienestar, la vuelta rápida
    this.tour.offer(null);
    if (this.library()) void this.loadLibrary();
    try {
      const { exercises, offline } = await this.customService.list();
      this.custom.set(exercises);
      this.offline.set(offline);
    } catch {
      // Sin propios (o sin conexión y sin copia): el catálogo dibujado sigue disponible
      this.offline.set(true);
    }
  }

  protected async loadLibrary(): Promise<void> {
    if (this.libState() === 'loading' || this.libState() === 'ready') return;
    this.libState.set('loading');
    try {
      this.libData.set(await this.libraryService.load());
      this.libState.set('ready');
    } catch {
      this.libState.set('error');
    }
  }

  protected setLibrary(value: boolean): void {
    if (value === this.library()) return;
    this.library.set(value);
    // "Propios" no aplica a la biblioteca
    if (value) {
      this.onlyCustom.set(false);
      void this.loadLibrary();
    }
    this.sync();
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.limit.set(PAGE);
  }

  protected markBroken(key: string): void {
    this.broken.update((s) => new Set(s).add(key));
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
    this.limit.set(PAGE);
    void this.router.navigate([], { queryParams: this.queryParams(), replaceUrl: true });
  }

  private queryParams(): Record<string, string | number | null> {
    return {
      fuente: this.library() ? 'biblioteca' : null,
      musculo: this.muscle(),
      equipo: this.gear(),
      propios: this.onlyCustom() && !this.library() ? 1 : null,
    };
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
