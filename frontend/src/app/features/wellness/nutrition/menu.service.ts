import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { isNetworkError } from '../../../core/offline/network';
import { OfflineDb } from '../../../core/offline/offline-db.service';
import { localToday } from '../../finance/finance-logic';
import { weekStart } from './food-calc';

export type MenuMeal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MenuItem {
  id: string;
  date: string;
  meal: MenuMeal;
  name: string;
  recipeId: string | null;
  /** Por porción (de la receta o escritas); null si no se saben */
  kcal: number | null;
  servings: number | null;
  /** Cuántos ingredientes trae (0 = receta por totales o texto) */
  ingredients: number;
  /** Quienes comen (todos salvo los que marcaron que no) */
  eaters: string[];
}

export interface MenuWeek {
  start: string;
  today: string;
  meals: MenuMeal[];
  members: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
    avatarPreset: string | null;
  }[];
  items: MenuItem[];
  /** Listas de compras del grupo donde puedo agregar */
  lists: { id: string; name: string }[];
  offline?: boolean;
}

export interface ShoppingLine {
  key: string;
  name: string;
  amount: number;
  unit: string;
}

export interface MenuItemInput {
  date: string;
  meal: MenuMeal;
  recipeId: string | null;
  name: string | null;
  kcal: number | null;
}

/** La copia se guarda por el lunes de la semana */
const weekKey = (familyId: string, date: string) => `menu:${familyId}:${weekStart(date)}`;

/** Menú semanal del grupo. Se puede ver sin conexión (la última copia de cada semana); los cambios necesitan conexión. */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly db = inject(OfflineDb);

  private url(familyId: string, path = ''): string {
    return `/api/families/${familyId}/menu${path}`;
  }

  private async keep(familyId: string, week: MenuWeek): Promise<MenuWeek> {
    await this.db.set(weekKey(familyId, week.start), week);
    return week;
  }

  async week(familyId: string, start: string | null): Promise<MenuWeek> {
    try {
      const week = await firstValueFrom(
        this.http.get<MenuWeek>(this.url(familyId), { params: start ? { start } : {} }),
      );
      return this.keep(familyId, week);
    } catch (err) {
      // Sin fecha (al abrir) se busca la copia de la semana de hoy según el dispositivo
      const cached = isNetworkError(err)
        ? await this.db.get<MenuWeek>(weekKey(familyId, start ?? localToday()))
        : undefined;
      if (!cached) throw err;
      return { ...cached, offline: true };
    }
  }

  async saveItem(familyId: string, id: string, input: MenuItemInput): Promise<MenuWeek> {
    return this.keep(
      familyId,
      await firstValueFrom(this.http.put<MenuWeek>(this.url(familyId, `/items/${id}`), input)),
    );
  }

  async removeItem(familyId: string, id: string): Promise<MenuWeek> {
    return this.keep(
      familyId,
      await firstValueFrom(this.http.delete<MenuWeek>(this.url(familyId, `/items/${id}`))),
    );
  }

  async setEats(familyId: string, id: string, eats: boolean): Promise<MenuWeek> {
    return this.keep(
      familyId,
      await firstValueFrom(
        this.http.put<MenuWeek>(this.url(familyId, `/items/${id}/eats`), { eats }),
      ),
    );
  }

  copyDay(familyId: string, date: string): Promise<{ added: number; skipped: number }> {
    return firstValueFrom(
      this.http.post<{ added: number; skipped: number }>(this.url(familyId, '/copy'), { date }),
    );
  }

  shopping(
    familyId: string,
    from: string,
    to: string,
  ): Promise<{ lines: ShoppingLine[]; noIngredients: string[] }> {
    return firstValueFrom(
      this.http.get<{ lines: ShoppingLine[]; noIngredients: string[] }>(
        this.url(familyId, '/shopping'),
        {
          params: { from, to },
        },
      ),
    );
  }

  toList(
    familyId: string,
    body: {
      from: string;
      to: string;
      listId: string | null;
      listName: string | null;
      skip: string[];
    },
  ): Promise<{ listId: string; added: number; updated: number }> {
    return firstValueFrom(
      this.http.post<{ listId: string; added: number; updated: number }>(
        this.url(familyId, '/shopping'),
        body,
      ),
    );
  }
}
