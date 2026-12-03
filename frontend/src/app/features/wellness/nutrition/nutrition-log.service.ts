import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineQueue } from '../../../core/offline/offline-queue';
import { sumNutrients, type Nutrients } from './food-calc';

export interface MealDef {
  id: string;
  name: string;
}

/** Lo anotado, con los valores ya calculados para la cantidad */
export interface LogItem extends Nutrients {
  kind: 'food' | 'recipe' | 'quick';
  /** 'generic:<ndb>', 'food:<id>', 'recipe:<id>' o null (solo calorías) */
  ref: string | null;
  name: string;
  amount: number | null;
  unit: 'g' | 'ml' | 'serving' | null;
  label: string | null;
}

export interface LogEntry extends LogItem {
  id: string;
  date: string;
  meal: string;
}

export interface Targets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Lo que suma el entrenamiento del día (si la persona lo activó en su perfil) */
  trainingKcal: number;
}

/** Comida familiar: lo que otra persona anotó que comimos juntos */
export interface MealShare {
  id: string;
  from: string;
  meal: string;
  recipe: Nutrients & { ref: string; name: string; servings: number; cookedG: number | null };
}

export interface DayView {
  date: string;
  today: string;
  /** Supervisados: se ven hábitos (comidas anotadas y agua), sin metas de calorías */
  habits: boolean;
  meals: MealDef[];
  target: Targets | null;
  water: { goal: number; ml: number; glass: number; bottle: number };
  entries: LogEntry[];
  totals: Nutrients;
  closed: boolean;
  shares: MealShare[];
  /** Personas de mis grupos (para avisarles de una comida familiar) */
  companions: { id: string; nickname: string }[];
  offline?: boolean;
}

export interface Summary {
  from: string;
  to: string;
  days: number;
  average: Nutrients | null;
  target: Omit<Targets, 'trainingKcal'> | null;
}

export interface NutritionSettings {
  meals: MealDef[];
  custom: boolean;
  own: boolean;
  target: Omit<Targets, 'trainingKcal'> | null;
  recommended: Omit<Targets, 'trainingKcal'> | null;
  habits: boolean;
  waterMl: number | null;
  waterSuggested: number;
  glassMl: number;
  bottleMl: number;
}

export interface SettingsInput {
  meals: MealDef[] | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  waterMl: number | null;
  glassMl: number;
  bottleMl: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: LogItem[];
}

const dayKey = (date: string) => `nutrition:day:${date}`;
/** El último día leído: sin red, un día sin copia se arma con sus comidas, metas y agua */
const LAST_KEY = 'nutrition:last';

/** Quita lo que no es de la entrada (para enviarla y para guardarla como comida) */
export const toItem = ({ id: _i, date: _d, meal: _m, ...item }: LogEntry): LogItem => item;

/** El día con una entrada agregada, cambiada o quitada (los totales se recalculan) */
export function withEntries(day: DayView, entries: LogEntry[]): DayView {
  return { ...day, entries, totals: sumNutrients(entries) };
}

/**
 * Registro diario de comidas y agua. Anotar, borrar, el agua y "Terminé por hoy" pasan por la cola sin conexión
 * (ids del dispositivo); los ajustes y las comidas guardadas necesitan conexión.
 */
@Injectable({ providedIn: 'root' })
export class NutritionLogService {
  private readonly http = inject(HttpClient);
  readonly queue = new OfflineQueue('nutrition:queue', 'nutrition');

  async day(date: string): Promise<DayView> {
    try {
      const view = await this.queue.read(dayKey(date), () =>
        firstValueFrom(this.http.get<DayView>(`/api/nutrition/days/${date}`)),
      );
      void this.queue.save(LAST_KEY, view);
      return view;
    } catch (err) {
      const last = isNetworkError(err) ? await this.queue.cached<DayView>(LAST_KEY) : undefined;
      if (!last) throw err;
      return withEntries(
        {
          ...last,
          date,
          water: { ...last.water, ml: 0 },
          closed: false,
          shares: [],
          offline: true,
        },
        [],
      );
    }
  }

  /** Guarda la copia del día que ve la pantalla (para seguir sin conexión) */
  private keep(day: DayView): Promise<void> {
    return this.queue.save(dayKey(day.date), day);
  }

  private mutate(
    m: { method: 'PUT' | 'DELETE'; url: string; body?: unknown },
    day: DayView,
  ): Promise<{ offline: boolean }> {
    return this.queue.mutate<{ offline: boolean }>(
      m,
      async () => {
        await this.keep(day);
        return { offline: true };
      },
      async () => {
        await this.keep(day);
        return { offline: false };
      },
    );
  }

  /** day: el día como queda después del cambio */
  saveEntry(e: LogEntry, day: DayView): Promise<{ offline: boolean }> {
    const { id, ...body } = e;
    return this.mutate({ method: 'PUT', url: `/api/nutrition/entries/${id}`, body }, day);
  }

  removeEntry(id: string, day: DayView): Promise<{ offline: boolean }> {
    return this.mutate({ method: 'DELETE', url: `/api/nutrition/entries/${id}` }, day);
  }

  saveDay(
    patch: { waterMl?: number; closed?: boolean },
    day: DayView,
  ): Promise<{ offline: boolean }> {
    return this.mutate({ method: 'PUT', url: `/api/nutrition/days/${day.date}`, body: patch }, day);
  }

  /** Avisa a quienes comieron conmigo esa receta (necesita conexión) */
  share(body: { date: string; meal: string; recipeId: string; to: string[] }): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/nutrition/shares', body));
  }

  /** "¿Cuánto comiste?" o "No comí"; devuelve el día actualizado */
  async answerShare(
    id: string,
    body: { amount: number; unit: 'serving' | 'g' } | { skip: true },
  ): Promise<DayView> {
    const day = await firstValueFrom(this.http.post<DayView>(`/api/nutrition/shares/${id}`, body));
    await this.keep(day);
    return day;
  }

  async summary(range: 'week' | 'month'): Promise<Summary | null> {
    try {
      return await this.queue.read(`nutrition:summary:${range}`, () =>
        firstValueFrom(this.http.get<Summary>('/api/nutrition/summary', { params: { range } })),
      );
    } catch {
      return null;
    }
  }

  settings(): Promise<NutritionSettings> {
    return this.queue.read('nutrition:settings', () =>
      firstValueFrom(this.http.get<NutritionSettings>('/api/nutrition/settings')),
    );
  }

  saveSettings(input: SettingsInput): Promise<NutritionSettings> {
    return firstValueFrom(this.http.put<NutritionSettings>('/api/nutrition/settings', input));
  }

  async savedMeals(): Promise<SavedMeal[]> {
    return this.queue.read('nutrition:saved', async () => {
      return (
        await firstValueFrom(
          this.http.get<{ savedMeals: SavedMeal[] }>('/api/nutrition/saved-meals'),
        )
      ).savedMeals;
    });
  }

  async saveMeal(name: string, items: LogItem[]): Promise<SavedMeal[]> {
    const { savedMeals } = await firstValueFrom(
      this.http.put<{ savedMeals: SavedMeal[] }>(
        `/api/nutrition/saved-meals/${crypto.randomUUID()}`,
        { name, items },
      ),
    );
    await this.queue.save('nutrition:saved', savedMeals);
    return savedMeals;
  }

  async removeSavedMeal(id: string): Promise<SavedMeal[]> {
    const { savedMeals } = await firstValueFrom(
      this.http.delete<{ savedMeals: SavedMeal[] }>(`/api/nutrition/saved-meals/${id}`),
    );
    await this.queue.save('nutrition:saved', savedMeals);
    return savedMeals;
  }
}
