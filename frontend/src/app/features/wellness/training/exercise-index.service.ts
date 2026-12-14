import { Injectable, computed, inject, signal } from '@angular/core';
import { CustomExercisesService } from '../exercises/custom-exercises.service';
import { EXERCISES, exerciseById } from '../exercises/exercise-catalog';
import { ExerciseLibraryService, libraryPhoto } from '../exercises/exercise-library.service';
import type { Drawing } from '../exercises/figure-engine';
import type { EquipmentId, Muscle } from '../exercises/muscles';
import {
  HOME_EQUIPMENT,
  type ExerciseMuscles,
  type ExerciseSource,
  type PlanItem,
  type Place,
} from './training-calc';

/** Un ejercicio que se puede poner en una rutina: dibujado, propio o de la biblioteca */
export interface ExerciseEntry {
  key: string;
  source: ExerciseSource;
  id: string;
  name: { es: string; en: string };
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
  drawing: Drawing | null;
  photo: string | null;
  /** Foto final (biblioteca): la miniatura alterna las dos */
  photoEnd: string | null;
  /** Pasos escritos por quien creó el ejercicio (propios) */
  instructions: string | null;
  /** Se registra en minutos (cardio de la biblioteca) */
  cardio: boolean;
  /** Ficha del ejercicio */
  link: string[];
}

export const entryKey = (source: ExerciseSource, id: string) => `${source}:${id}`;

/** Que el ejercicio se pueda hacer con el equipo del lugar (sin equipo = en cualquier parte) */
export function fitsPlace(e: Pick<ExerciseEntry, 'equipment'>, place: Place): boolean {
  return place === 'gym' || e.equipment.every((q) => HOME_EQUIPMENT.includes(q));
}

/**
 * Ejercicios equivalentes para "Cambiar": comparten algún músculo principal, se hacen con el equipo del lugar
 * y son del mismo tipo (fuerza o cardio). Primero los que trabajan exactamente los mismos principales,
 * luego por músculos en común; los dibujados ganan en un empate (tienen animación).
 */
export function equivalents(
  target: ExerciseEntry,
  all: ExerciseEntry[],
  place: Place,
  limit = 12,
): ExerciseEntry[] {
  const same = (a: Muscle[], b: Muscle[]) => a.length === b.length && a.every((m) => b.includes(m));
  const overlap = (a: Muscle[], b: Muscle[]) => a.filter((m) => b.includes(m)).length;
  return all
    .filter(
      (e) =>
        e.key !== target.key &&
        e.cardio === target.cardio &&
        fitsPlace(e, place) &&
        overlap(e.primary, target.primary) > 0,
    )
    .map((e) => ({
      e,
      score:
        (same(e.primary, target.primary) ? 10 : 0) +
        overlap(e.primary, target.primary) * 3 +
        overlap(e.secondary, target.secondary) +
        (e.source === 'drawn' ? 2 : 0) -
        // Sin músculos de más que no estaban
        e.primary.filter((m) => !target.primary.includes(m)).length,
    }))
    .sort((a, b) => b.score - a.score || a.e.name.en.localeCompare(b.e.name.en))
    .slice(0, limit)
    .map(({ e }) => e);
}

/**
 * Índice de todos los ejercicios para el plan: los dibujados siempre; los propios (míos y compartidos)
 * y la biblioteca cuando cargan. Lo que no carga (sin conexión y sin copia) simplemente no aparece,
 * y un ejercicio del plan que ya no existe se muestra como "ejercicio borrado".
 */
@Injectable({ providedIn: 'root' })
export class ExerciseIndexService {
  private readonly customService = inject(CustomExercisesService);
  private readonly library = inject(ExerciseLibraryService);

  private readonly custom = signal<ExerciseEntry[]>([]);
  private readonly libEntries = signal<ExerciseEntry[]>([]);
  private libLoading: Promise<void> | null = null;

  private readonly drawn: ExerciseEntry[] = EXERCISES.map((e) => ({
    key: entryKey('drawn', e.id),
    source: 'drawn',
    id: e.id,
    name: e.name,
    primary: e.primary,
    secondary: e.secondary,
    equipment: e.equipment,
    drawing: e.drawing,
    photo: null,
    photoEnd: null,
    instructions: null,
    cardio: false,
    link: ['/bienestar/ejercicios', e.id],
  }));

  readonly all = computed(() => [...this.drawn, ...this.custom(), ...this.libEntries()]);
  private readonly byKey = computed(() => new Map(this.all().map((e) => [e.key, e])));

  /**
   * Los propios se piden en cada llamada (pudo crearse uno desde la última vez);
   * la biblioteca una sola vez, salvo que haya fallado.
   */
  async load(): Promise<void> {
    this.libLoading ??= this.loadLibrary().then(() => {
      if (!this.libEntries().length) this.libLoading = null;
    });
    await Promise.all([this.loadCustom(), this.libLoading]);
  }

  find(source: ExerciseSource, id: string): ExerciseEntry | undefined {
    return this.byKey().get(entryKey(source, id));
  }

  /** Para el volumen semanal */
  readonly musclesOf = (item: Pick<PlanItem, 'source' | 'exerciseId'>): ExerciseMuscles | null =>
    this.find(item.source, item.exerciseId) ?? null;

  private async loadCustom(): Promise<void> {
    try {
      const { exercises } = await this.customService.list();
      this.custom.set(
        exercises.map((c) => ({
          key: entryKey('custom', c.id),
          source: 'custom',
          id: c.id,
          name: { es: c.name, en: c.name },
          primary: c.primary,
          secondary: c.secondary,
          equipment: c.equipment,
          drawing: c.figureId ? (exerciseById(c.figureId)?.drawing ?? null) : null,
          photo: null,
          photoEnd: null,
          instructions: c.instructions,
          cardio: false,
          link: ['/bienestar/ejercicios/propio', c.id],
        })),
      );
    } catch {
      // Sin propios: el resto sigue disponible
    }
  }

  private async loadLibrary(): Promise<void> {
    try {
      const data = await this.library.load();
      this.libEntries.set(
        data.exercises.map((e) => ({
          key: entryKey('library', e.id),
          source: 'library',
          id: e.id,
          name: e.name,
          primary: e.primary,
          secondary: e.secondary,
          equipment: e.equipment,
          drawing: null,
          photo: libraryPhoto(data.imageBase, e, 0),
          photoEnd: libraryPhoto(data.imageBase, e, 1),
          instructions: null,
          cardio: e.category === 'cardio',
          link: ['/bienestar/ejercicios/biblioteca', e.id],
        })),
      );
    } catch {
      // Sin biblioteca: quedan los dibujados y los propios
    }
  }
}
