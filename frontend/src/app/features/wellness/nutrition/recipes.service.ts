import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import type { Nutrients, RecipeIngredient, RecipeTag } from './food-calc';

/** Receta (mía o compartida por alguien de mis grupos). Los valores son por porción. */
export interface Recipe extends Nutrients {
  id: string;
  name: string;
  mode: 'totals' | 'ingredients';
  servings: number;
  cookedG: number | null;
  ingredients: RecipeIngredient[];
  tags: RecipeTag[];
  instructions: string | null;
  shared: boolean;
  owner: { id: string; nickname: string };
  mine: boolean;
}

/** Lo que se envía: en modo ingredientes solo la referencia, la cantidad y cómo se eligió (el servidor copia los valores) */
export type RecipeInput = Omit<
  Recipe,
  'id' | 'owner' | 'mine' | 'ingredients' | keyof Nutrients
> & {
  [K in keyof Nutrients]: Nutrients[K] | null;
} & { id?: string; ingredients: { ref: string; amount: number; label: string | null }[] };

const CACHE_KEY = 'recipes:list';

/** Recetas: la lista queda en el dispositivo para verlas sin conexión; crear, cambiar y copiar necesitan conexión */
@Injectable({ providedIn: 'root' })
export class RecipesService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);

  async list(): Promise<{ recipes: Recipe[]; offline: boolean }> {
    try {
      const { recipes } = await firstValueFrom(
        this.http.get<{ recipes: Recipe[] }>('/api/recipes'),
      );
      void this.offlineDb.set(CACHE_KEY, recipes);
      return { recipes, offline: false };
    } catch (err) {
      const cached = isNetworkError(err)
        ? await this.offlineDb.get<Recipe[]>(CACHE_KEY)
        : undefined;
      if (cached) return { recipes: cached, offline: true };
      throw err;
    }
  }

  async get(id: string): Promise<{ recipe: Recipe; offline: boolean }> {
    try {
      const { recipe } = await firstValueFrom(
        this.http.get<{ recipe: Recipe }>(`/api/recipes/${id}`),
      );
      return { recipe, offline: false };
    } catch (err) {
      const cached = isNetworkError(err)
        ? (await this.offlineDb.get<Recipe[]>(CACHE_KEY))?.find((r) => r.id === id)
        : undefined;
      if (cached) return { recipe: cached, offline: true };
      throw err;
    }
  }

  async create(input: RecipeInput): Promise<Recipe> {
    return (await firstValueFrom(this.http.post<{ recipe: Recipe }>('/api/recipes', input))).recipe;
  }

  async update(id: string, input: RecipeInput): Promise<Recipe> {
    return (await firstValueFrom(this.http.put<{ recipe: Recipe }>(`/api/recipes/${id}`, input)))
      .recipe;
  }

  remove(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/recipes/${id}`));
  }

  async copy(id: string): Promise<Recipe> {
    return (await firstValueFrom(this.http.post<{ recipe: Recipe }>(`/api/recipes/${id}/copy`, {})))
      .recipe;
  }
}
