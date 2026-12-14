import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { SyncStatus } from '../../../core/offline/sync-status.service';
import { openModal } from '../../../shared/modal';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { MUSCLES, Muscle, fold } from '../exercises/muscles';
import {
  ExerciseEntry,
  ExerciseIndexService,
  equivalents,
  fitsPlace,
} from './exercise-index.service';
import { CreateExerciseDialogComponent } from './create-exercise-dialog.component';
import { ExercisePreviewComponent } from './exercise-preview.component';
import { ExerciseThumbComponent } from './exercise-thumb.component';
import type { Place } from './training-calc';

const PAGE = 40;

/**
 * Ventana para elegir un ejercicio: "Agregar" (todos, con búsqueda y filtro por músculo) o "Cambiar"
 * (equivalentes: mismos músculos principales y el equipo del lugar del plan).
 */
@Component({
  selector: 'oh-exercise-picker',
  imports: [TPipe, ExerciseThumbComponent, ExercisePreviewComponent, CreateExerciseDialogComponent],
  template: `
    <dialog #dialog aria-labelledby="picker-title" (close)="target.set(null)">
      <div class="head">
        <h2 id="picker-title">
          @if (target(); as t) {
            {{ 'wellness.training.picker.swapTitle' | t: { name: t.name[locale()] } }}
          } @else {
            {{ 'wellness.training.picker.title' | t }}
          }
        </h2>
        <button type="button" class="oh-btn oh-btn--text" (click)="close()">
          {{ 'wellness.training.picker.close' | t }}
        </button>
      </div>

      @if (target()) {
        <p class="oh-muted intro">
          {{ 'wellness.training.picker.swapIntro' | t: { place: placeName() } }}
        </p>
      } @else {
        <div class="filters">
          <input
            class="oh-input"
            type="search"
            autocomplete="off"
            [attr.aria-label]="'wellness.training.picker.search' | t"
            [placeholder]="'wellness.training.picker.search' | t"
            [value]="query()"
            (input)="setQuery($any($event.target).value)"
          />
          <select
            class="oh-input"
            [attr.aria-label]="'wellness.exercises.muscle' | t"
            (change)="setMuscle($any($event.target).value)"
          >
            <option value="">{{ 'wellness.exercises.allMuscles' | t }}</option>
            @for (m of muscles; track m) {
              <option [value]="m" [selected]="muscle() === m">{{ muscleName(m) }}</option>
            }
          </select>
        </div>
        @if (place() === 'home') {
          <label class="check">
            <input
              type="checkbox"
              [checked]="homeOnly()"
              (change)="homeOnly.set($any($event.target).checked); limit.set(page)"
            />
            {{ 'wellness.training.picker.homeOnly' | t }}
          </label>
        }
      }

      @if (canCreate()) {
        <button type="button" class="oh-btn oh-btn--tonal create" (click)="create()">
          {{ 'wellness.training.picker.create' | t }}
        </button>
      }

      @if (shown().length) {
        <ul class="list">
          @for (e of visible(); track e.key) {
            <li>
              <button
                type="button"
                class="thumb"
                [attr.aria-label]="'wellness.training.preview.open' | t: { name: e.name[locale()] }"
                (click)="showPreview(e)"
              >
                <oh-exercise-thumb [entry]="e" />
              </button>
              <button type="button" class="row" (click)="pick(e)">
                <span class="text">
                  <strong>{{ e.name[locale()] }}</strong>
                  <span class="muscles">{{ musclesOf(e) }}</span>
                </span>
                <span class="tag">{{ sourceName(e) }}</span>
              </button>
            </li>
          }
        </ul>
        @if (visible().length < shown().length) {
          <button
            type="button"
            class="oh-btn oh-btn--tonal more"
            (click)="limit.set(limit() + page)"
          >
            {{ 'wellness.training.picker.more' | t }}
          </button>
        }
      } @else {
        <div class="none">
          <p class="oh-muted">{{ 'wellness.training.picker.none' | t }}</p>
          @if (canCreate() && query().trim(); as q) {
            <button type="button" class="oh-btn oh-btn--filled" (click)="create(q)">
              {{ 'wellness.training.picker.createNamed' | t: { name: q } }}
            </button>
          }
        </div>
      }
      <oh-exercise-preview />
      <oh-create-exercise-dialog />
    </dialog>
  `,
  styleUrl: './exercise-picker.component.scss',
})
export class ExercisePickerComponent {
  readonly picked = output<ExerciseEntry>();

  private readonly i18n = inject(I18n);
  private readonly index = inject(ExerciseIndexService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly preview = viewChild.required(ExercisePreviewComponent);
  private readonly createDialog = viewChild.required(CreateExerciseDialogComponent);
  private readonly sync = inject(SyncStatus);
  private readonly practice = inject(PracticeMode);

  protected readonly locale = this.i18n.locale;
  protected readonly muscles = MUSCLES;
  protected readonly page = PAGE;
  protected readonly target = signal<ExerciseEntry | null>(null);
  protected readonly place = signal<Place>('gym');
  protected readonly query = signal('');
  protected readonly muscle = signal<Muscle | null>(null);
  protected readonly homeOnly = signal(true);
  protected readonly limit = signal(PAGE);

  protected readonly shown = computed(() => {
    const all = this.index.all();
    const target = this.target();
    if (target) return equivalents(target, all, this.place());
    const locale = this.locale();
    const q = fold(this.query().trim());
    const m = this.muscle();
    const order = { drawn: 0, custom: 1, library: 2 };
    return all
      .filter(
        (e) =>
          (this.place() === 'gym' || !this.homeOnly() || fitsPlace(e, 'home')) &&
          (!m || e.primary.includes(m) || e.secondary.includes(m)) &&
          (!q || fold(`${e.name.es} ${e.name.en} ${this.musclesOf(e)}`).includes(q)),
      )
      .sort(
        (a, b) =>
          (m ? Number(b.primary.includes(m)) - Number(a.primary.includes(m)) : 0) ||
          order[a.source] - order[b.source] ||
          a.name[locale].localeCompare(b.name[locale], locale),
      );
  });

  protected readonly visible = computed(() => this.shown().slice(0, this.limit()));
  /** Crear un propio necesita conexión (y en la práctica del tutorial no se crean de verdad) */
  protected readonly canCreate = computed(() => this.sync.online() && !this.practice.active());

  /** Agregar (sin target) o cambiar un ejercicio por uno equivalente */
  open(place: Place, target: ExerciseEntry | null = null): void {
    void this.index.load();
    this.place.set(place);
    this.target.set(target);
    this.query.set('');
    this.muscle.set(null);
    this.homeOnly.set(true);
    this.limit.set(PAGE);
    openModal(this.dialog().nativeElement);
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected pick(e: ExerciseEntry): void {
    this.picked.emit(e);
    this.close();
  }

  /** Verlo en movimiento antes de elegirlo; el botón de la vista previa lo elige */
  protected async showPreview(e: ExerciseEntry): Promise<void> {
    const label = this.i18n.t(`wellness.training.preview.${this.target() ? 'swap' : 'add'}`);
    if (await this.preview().open(e, label)) this.pick(e);
  }

  /** Crea un propio en una ventana y lo agrega (o lo pone en lugar del que se cambia) */
  protected async create(name = ''): Promise<void> {
    const ex = await this.createDialog().open(name);
    if (!ex) return;
    await this.index.load();
    const e = this.index.find('custom', ex.id);
    if (e) this.pick(e);
  }

  protected setQuery(v: string): void {
    this.query.set(v);
    this.limit.set(PAGE);
  }

  protected setMuscle(v: string): void {
    this.muscle.set((v || null) as Muscle | null);
    this.limit.set(PAGE);
  }

  protected placeName(): string {
    return this.i18n.t(`wellness.training.edit.${this.place()}`);
  }

  protected sourceName(e: ExerciseEntry): string {
    return this.i18n.t(`wellness.training.picker.${e.source}`);
  }

  protected muscleName(m: Muscle): string {
    return this.i18n.t(`wellness.muscles.${m}`);
  }

  protected musclesOf(e: ExerciseEntry): string {
    return e.primary.map((m) => this.muscleName(m)).join(', ');
  }
}
