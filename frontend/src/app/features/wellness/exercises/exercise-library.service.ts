import { Injectable } from '@angular/core';
import type { EquipmentId, Muscle } from './muscles';

export type LibraryLevel = 'beginner' | 'intermediate' | 'expert';
export type LibraryCategory =
  'strength' | 'stretching' | 'plyometrics' | 'powerlifting' | 'olympic' | 'strongman' | 'cardio';

/** Un ejercicio de la biblioteca (Free Exercise DB), como lo deja scripts/gen-library.ts del backend */
export interface LibraryExercise {
  id: string;
  name: { es: string; en: string };
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
  category: LibraryCategory;
  level: LibraryLevel;
  /** Cuántas fotos tiene (0, o 2: inicio y final) */
  photos: number;
  /** Si tiene instrucciones en español */
  es: boolean;
  /** En qué archivo de instrucciones está */
  part: number;
}

export interface LibraryData {
  imageBase: string;
  exercises: LibraryExercise[];
}

export interface LibrarySteps {
  en: string[];
  es?: string[];
}

/**
 * Biblioteca de ejercicios: se carga solo cuando se abre (la lista, ~35 KB comprimida) y las instrucciones
 * por partes al abrir una ficha. El service worker guarda los archivos y las fotos para usarlos sin conexión.
 */
@Injectable({ providedIn: 'root' })
export class ExerciseLibraryService {
  private data: Promise<LibraryData> | null = null;
  private readonly parts = new Map<number, Promise<Record<string, LibrarySteps>>>();

  /** La lista completa. Si falla (sin conexión y sin copia), el siguiente intento vuelve a pedirla. */
  load(): Promise<LibraryData> {
    this.data ??= this.fetchJson<LibraryData>('/data/exercise-library.json').catch((e: unknown) => {
      this.data = null;
      throw e;
    });
    return this.data;
  }

  async byId(id: string): Promise<LibraryExercise | null> {
    const { exercises } = await this.load();
    return exercises.find((e) => e.id === id) ?? null;
  }

  async steps(ex: LibraryExercise): Promise<LibrarySteps> {
    let part = this.parts.get(ex.part);
    if (!part) {
      part = this.fetchJson<Record<string, LibrarySteps>>(
        `/data/exercise-library-steps-${ex.part}.json`,
      ).catch((e: unknown) => {
        this.parts.delete(ex.part);
        throw e;
      });
      this.parts.set(ex.part, part);
    }
    return (await part)[ex.id] ?? { en: [] };
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  }
}

/** Dirección de la foto n (0 = inicio, 1 = final) */
export function libraryPhoto(base: string, ex: LibraryExercise, n: number): string | null {
  return n < ex.photos ? `${base}${ex.id}/${n}.jpg` : null;
}
