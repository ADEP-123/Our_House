import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import { fold } from '../exercises/muscles';
import type { FoodGroup, FoodPortion, GenericFood, Nutrients } from './food-calc';

export type FoodSource = 'manual' | 'usda' | 'off';

/** Alimento propio (mío o compartido por alguien de mis grupos) */
export interface Food extends Nutrients {
  id: string;
  name: string;
  brand: string | null;
  basis: 'g' | 'ml';
  portions: FoodPortion[];
  source: FoodSource;
  sourceRef: string | null;
  barcode: string | null;
  nutriscore: string | null;
  nova: number | null;
  shared: boolean;
  owner: { id: string; nickname: string };
  mine: boolean;
}

export type FoodInput = Omit<Food, 'id' | 'owner' | 'mine'> & { id?: string };

/** Lo que muestra la lista: un genérico o un alimento propio, con nombre y porciones en el idioma de la app */
export interface FoodEntry extends Nutrients {
  /** 'generic:<ndb>' o 'food:<id>' (también es la referencia de favoritos) */
  ref: string;
  name: string;
  brand: string | null;
  basis: 'g' | 'ml';
  portions: FoodPortion[];
  group: FoodGroup | null;
  food: Food | null;
  /** Texto para buscar: nombres en los dos idiomas y marca, sin tildes */
  search: string;
}

/** Resultado de USDA (del backend) o de Open Food Facts, listo para revisar y guardar */
export interface FoodCandidate extends Nutrients {
  source: 'usda' | 'off';
  sourceRef: string;
  name: string;
  brand: string | null;
  basis: 'g' | 'ml';
  portions: FoodPortion[];
  barcode: string | null;
  nutriscore: string | null;
  nova: number | null;
  /** Le faltan valores obligatorios: hay que completarlos a mano */
  incomplete: boolean;
}

export interface FoodsView {
  foods: Food[];
  favorites: string[];
  /** Los últimos alimentos usados (en recetas; luego en el registro diario) */
  recent: string[];
  /** Si el servidor tiene la llave de USDA */
  usda: boolean;
  offline: boolean;
}

const CACHE_KEY = 'foods:list';

export const genericEntry = (g: GenericFood, locale: 'es' | 'en'): FoodEntry => ({
  ...g,
  ref: `generic:${g.id}`,
  name: g.name[locale],
  brand: null,
  basis: 'g',
  portions: g.portions.map((p) => ({ name: `1 ${p.name[locale]}`, g: p.g })),
  group: g.group,
  food: null,
  search: fold(`${g.name.es} ${g.name.en}`),
});

export const foodEntry = (f: Food): FoodEntry => ({
  ...f,
  ref: `food:${f.id}`,
  group: null,
  food: f,
  search: fold(`${f.name} ${f.brand ?? ''}`),
});

/**
 * Alimentos: los genéricos (archivo estático, el service worker lo guarda), los propios (API, con copia en el
 * dispositivo) y los favoritos. Crear, cambiar, borrar y buscar en USDA necesitan conexión.
 */
@Injectable({ providedIn: 'root' })
export class FoodsService {
  private readonly http = inject(HttpClient);
  private readonly offlineDb = inject(OfflineDb);
  private genericList: Promise<GenericFood[]> | null = null;

  /** Los genéricos de USDA. Si falla, el siguiente intento vuelve a pedirlos. */
  generics(): Promise<GenericFood[]> {
    this.genericList ??= fetch('/data/generic-foods.json')
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return ((await res.json()) as { foods: GenericFood[] }).foods;
      })
      .catch((e: unknown) => {
        this.genericList = null;
        throw e;
      });
    return this.genericList;
  }

  async list(): Promise<FoodsView> {
    try {
      const view = await firstValueFrom(this.http.get<Omit<FoodsView, 'offline'>>('/api/foods'));
      void this.offlineDb.set(CACHE_KEY, view);
      return { ...view, offline: false };
    } catch (err) {
      const cached = isNetworkError(err)
        ? await this.offlineDb.get<Omit<FoodsView, 'offline'>>(CACHE_KEY)
        : undefined;
      if (cached) return { ...cached, usda: false, offline: true };
      throw err;
    }
  }

  async get(id: string): Promise<Food> {
    try {
      return (await firstValueFrom(this.http.get<{ food: Food }>(`/api/foods/${id}`))).food;
    } catch (err) {
      const cached = isNetworkError(err)
        ? (await this.offlineDb.get<Omit<FoodsView, 'offline'>>(CACHE_KEY))?.foods.find(
            (f) => f.id === id,
          )
        : undefined;
      if (cached) return cached;
      throw err;
    }
  }

  async create(input: FoodInput): Promise<Food> {
    return (await firstValueFrom(this.http.post<{ food: Food }>('/api/foods', input))).food;
  }

  async update(id: string, input: FoodInput): Promise<Food> {
    const { source: _s, sourceRef: _r, ...body } = input;
    return (await firstValueFrom(this.http.put<{ food: Food }>(`/api/foods/${id}`, body))).food;
  }

  remove(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/foods/${id}`));
  }

  async favorite(ref: string, on: boolean): Promise<string[]> {
    return (
      await firstValueFrom(
        this.http.put<{ favorites: string[] }>('/api/foods/favorites', { ref, on }),
      )
    ).favorites;
  }

  async usda(q: string): Promise<FoodCandidate[]> {
    const { results } = await firstValueFrom(
      this.http.get<{
        results: (Nutrients & { fdcId: string; name: string; portions: FoodPortion[] })[];
      }>('/api/foods/usda', { params: { q } }),
    );
    return results.map((r) => ({
      ...r,
      source: 'usda',
      sourceRef: r.fdcId,
      brand: null,
      basis: 'g',
      barcode: null,
      nutriscore: null,
      nova: null,
      incomplete: false,
    }));
  }
}
