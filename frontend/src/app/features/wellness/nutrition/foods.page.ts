import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { fold } from '../exercises/muscles';
import { formatNumber } from '../units';
import { WellnessNavComponent } from '../wellness-nav.component';
import { FOOD_GROUPS, type FoodGroup, type GenericFood } from './food-calc';
import { FoodEntry, FoodsService, FoodsView, foodEntry, genericEntry } from './foods.service';
import { MacroBarComponent } from './macro-bar.component';
import { NutritionTabsComponent } from './nutrition-tabs.component';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

type Filter = 'all' | 'favorites' | 'recent' | 'mine' | FoodGroup;

/** Filas que se muestran de una vez ("Ver más" agrega otras tantas) */
const PAGE = 40;

/**
 * Alimentos: favoritos arriba, mis alimentos (y los compartidos de mis grupos) y los genéricos de USDA. Búsqueda sin
 * tildes en los dos idiomas; filtros por favoritos, propios o grupo. Abajo, los caminos para agregar uno que no está:
 * USDA, Open Food Facts, código de barras o a mano. /bienestar/nutricion/alimentos
 */
@Component({
  selector: 'oh-foods-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    MacroBarComponent,
    NutritionTabsComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './foods.page.html',
  styleUrl: './foods.page.scss',
})
export class FoodsPage implements OnInit {
  private readonly service = inject(FoodsService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly groups = FOOD_GROUPS;
  protected readonly view = signal<FoodsView | null>(null);
  private readonly generic = signal<GenericFood[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly limit = signal(PAGE);

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    this.query.set(q.get('q') ?? '');
    const f = q.get('filtro') as Filter | null;
    if (f && (['all', 'favorites', 'mine', ...FOOD_GROUPS] as string[]).includes(f))
      this.filter.set(f);
    await this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [view, generic] = await Promise.all([this.service.list(), this.service.generics()]);
      this.view.set(view);
      this.generic.set(generic);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected readonly offline = computed(() => !!this.view()?.offline);
  private readonly favorites = computed(() => new Set(this.view()?.favorites ?? []));

  private readonly entries = computed<FoodEntry[]>(() => {
    const locale = this.i18n.locale();
    return [
      ...(this.view()?.foods ?? []).map(foodEntry),
      ...this.generic()
        .map((g) => genericEntry(g, locale))
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    ];
  });

  /** Favoritos primero, luego los propios y luego los genéricos; en "Recientes", del más reciente al más viejo */
  protected readonly shown = computed(() => {
    const words = fold(this.query()).split(/\s+/).filter(Boolean);
    const f = this.filter();
    const fav = this.favorites();
    if (f === 'recent') {
      const byRef = new Map(this.entries().map((e) => [e.ref, e]));
      return (this.view()?.recent ?? [])
        .map((r) => byRef.get(r))
        .filter((e): e is FoodEntry => !!e && words.every((w) => e.search.includes(w)));
    }
    const list = this.entries().filter(
      (e) =>
        words.every((w) => e.search.includes(w)) &&
        (f === 'all' ||
          (f === 'favorites' ? fav.has(e.ref) : f === 'mine' ? !!e.food : e.group === f)),
    );
    return [...list.filter((e) => fav.has(e.ref)), ...list.filter((e) => !fav.has(e.ref))];
  });
  protected readonly visible = computed(() => this.shown().slice(0, this.limit()));

  protected isFavorite(e: FoodEntry): boolean {
    return this.favorites().has(e.ref);
  }

  protected link(e: FoodEntry): string[] {
    return e.food
      ? ['/bienestar/nutricion/alimentos', e.food.id]
      : ['/bienestar/nutricion/alimentos/generico', e.ref.slice('generic:'.length)];
  }

  protected line(e: FoodEntry): string {
    const f = (v: number) => formatNumber(v, this.i18n.locale(), 1);
    return this.i18n.t(
      e.basis === 'ml' ? 'wellness.nutrition.per100ml' : 'wellness.nutrition.per100g',
      {
        kcal: Math.round(e.kcal),
        p: f(e.protein),
        c: f(e.carbs),
        f: f(e.fat),
      },
    );
  }

  protected owner(e: FoodEntry): string | null {
    if (!e.food) return null;
    return e.food.mine ? this.i18n.t('wellness.custom.yours') : e.food.owner.nickname;
  }

  protected groupName(g: FoodGroup): string {
    return this.i18n.t(`wellness.nutrition.groups.${g}`);
  }

  protected setQuery(q: string): void {
    this.query.set(q);
    this.limit.set(PAGE);
    this.syncUrl();
  }

  protected setFilter(f: Filter): void {
    this.filter.set(this.filter() === f ? 'all' : f);
    this.limit.set(PAGE);
    this.syncUrl();
  }

  protected more(): void {
    this.limit.update((n) => n + PAGE);
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      queryParams: {
        q: this.query() || null,
        filtro: this.filter() === 'all' ? null : this.filter(),
      },
      replaceUrl: true,
    });
  }

  protected async toggleFavorite(e: FoodEntry): Promise<void> {
    const view = this.view();
    if (!view || view.offline) return;
    try {
      const favorites = await this.service.favorite(e.ref, !this.isFavorite(e));
      this.view.set({ ...view, favorites });
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    }
  }
}
