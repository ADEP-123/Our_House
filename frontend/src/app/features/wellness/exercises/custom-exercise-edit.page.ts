import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { CustomExercise, CustomExercisesService } from './custom-exercises.service';
import { EXERCISES, exerciseById } from './exercise-catalog';
import { ExerciseFigureComponent } from './exercise-figure.component';
import { MuscleMapComponent } from './muscle-map.component';
import { EQUIPMENT, EquipmentId, MUSCLES, Muscle, fold } from './muscles';

const MAX_PRIMARY = 4;
const MAX_SECONDARY = 6;
const FIGURE_CHOICES = 12;

/**
 * Crear o editar un ejercicio propio: nombre, músculos (con el mapa al lado), equipo, un dibujo
 * parecido del catálogo como referencia (opcional), instrucciones y si se comparte con mis grupos.
 * /bienestar/ejercicios/nuevo y /bienestar/ejercicios/propio/:customId/editar.
 * Con [embedded] va dentro de una ventana (crear desde el buscador de la rutina): sin enlace de volver
 * ni título, y al guardar avisa con (saved) en lugar de ir a la ficha.
 */
@Component({
  selector: 'oh-custom-exercise-edit-page',
  imports: [RouterLink, TPipe, ExerciseFigureComponent, MuscleMapComponent],
  templateUrl: './custom-exercise-edit.page.html',
  styleUrl: './custom-exercise-edit.page.scss',
})
export class CustomExerciseEditPage {
  /** Vacío al crear */
  readonly customId = input<string>('');
  readonly embedded = input(false);
  /** Nombre con el que empieza (lo que se buscaba) */
  readonly initialName = input('');
  readonly saved = output<CustomExercise>();

  private readonly service = inject(CustomExercisesService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);

  protected readonly muscles = MUSCLES;
  protected readonly equipmentList = EQUIPMENT;
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);

  protected readonly name = signal('');
  protected readonly primary = signal<Muscle[]>([]);
  protected readonly secondary = signal<Muscle[]>([]);
  protected readonly equipment = signal<EquipmentId[]>([]);
  protected readonly instructions = signal('');
  protected readonly figureId = signal<string | null>(null);
  protected readonly shared = signal(false);
  protected readonly figureQuery = signal('');

  protected readonly editing = computed(() => !!this.customId());
  protected readonly figure = computed(() => {
    const id = this.figureId();
    return id ? exerciseById(id) : null;
  });

  /** Dibujos sugeridos: primero los que trabajan los mismos músculos principales */
  protected readonly figureChoices = computed(() => {
    const q = fold(this.figureQuery().trim());
    const p = this.primary();
    const locale = this.i18n.locale();
    const score = (ids: Muscle[]) => ids.filter((m) => p.includes(m)).length;
    return EXERCISES.filter((e) => !q || fold(e.name[locale]).includes(q))
      .map((e) => ({ e, s: score(e.primary) * 2 + score(e.secondary) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, FIGURE_CHOICES)
      .map(({ e }) => e);
  });

  constructor() {
    effect(() => {
      const name = this.initialName();
      untracked(() => this.name.set(name));
    });
    effect(() => {
      const id = this.customId();
      untracked(() => {
        if (id) void this.load(id);
      });
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const ex = await this.service.get(id);
      if (!ex.mine) {
        this.loadError.set(this.i18n.error('EXERCISE_OWNER_ONLY'));
        return;
      }
      this.name.set(ex.name);
      this.primary.set(ex.primary);
      this.secondary.set(ex.secondary);
      this.equipment.set(ex.equipment);
      this.instructions.set(ex.instructions ?? '');
      this.figureId.set(ex.figureId);
      this.shared.set(ex.shared);
    } catch (err) {
      this.loadError.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  /** Un toque: principal → secundario → nada (y respeta los máximos) */
  protected toggleMuscle(m: Muscle): void {
    const p = this.primary();
    const s = this.secondary();
    if (p.includes(m)) {
      this.primary.set(p.filter((x) => x !== m));
      if (s.length < MAX_SECONDARY) this.secondary.set([...s, m]);
    } else if (s.includes(m)) {
      this.secondary.set(s.filter((x) => x !== m));
    } else if (p.length < MAX_PRIMARY) {
      this.primary.set([...p, m]);
    } else if (s.length < MAX_SECONDARY) {
      this.secondary.set([...s, m]);
    }
  }

  protected muscleState(m: Muscle): 'primary' | 'secondary' | 'off' {
    return this.primary().includes(m)
      ? 'primary'
      : this.secondary().includes(m)
        ? 'secondary'
        : 'off';
  }

  protected toggleEquipment(e: EquipmentId): void {
    this.equipment.update((list) =>
      list.includes(e) ? list.filter((x) => x !== e) : [...list, e],
    );
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected fieldError(name: string): string | null {
    const code = this.fieldErrors()[name];
    return code ? this.i18n.error(code) : null;
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    const missing: Record<string, string> = {};
    if (!name) missing['name'] = 'EXERCISE_NAME_REQUIRED';
    if (!this.primary().length) missing['primary'] = 'EXERCISE_PRIMARY_REQUIRED';
    if (Object.keys(missing).length) {
      this.fieldErrors.set(missing);
      return;
    }
    const input = {
      name,
      primary: this.primary(),
      secondary: this.secondary(),
      equipment: this.equipment(),
      instructions: this.instructions().trim() || null,
      figureId: this.figureId(),
      shared: this.shared(),
    };
    this.busy.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      const saved = this.editing()
        ? await this.service.update(this.customId(), input)
        : await this.service.create(input);
      this.toast.show(this.i18n.t('wellness.custom.saved'));
      if (this.embedded()) this.saved.emit(saved);
      else await this.router.navigate(['/bienestar/ejercicios/propio', saved.id]);
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'VALIDATION') this.fieldErrors.set(e.fields);
      else if (e.code === 'EXERCISE_NAME_TAKEN') this.fieldErrors.set({ name: e.code });
      else this.error.set(this.i18n.error(e.code));
    } finally {
      this.busy.set(false);
    }
  }

  protected muscleName(m: Muscle): string {
    return this.i18n.t(`wellness.muscles.${m}`);
  }

  protected equipmentName(e: EquipmentId): string {
    return this.i18n.t(`wellness.equipment.${e}`);
  }
}
