import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { AvatarComponent } from '../../../shared/avatar.component';
import { openModal } from '../../../shared/modal';
import { ToastService } from '../../../shared/toast.service';
import { FamiliesService } from '../../families/families.service';
import { plusDays } from '../fitness-calc';
import { fold } from '../exercises/muscles';
import { WellnessNavComponent } from '../wellness-nav.component';
import { MenuItem, MenuItemInput, MenuMeal, MenuService, MenuWeek } from './menu.service';
import { MenuShoppingComponent } from './menu-shopping.component';
import { NutritionTabsComponent } from './nutrition-tabs.component';
import { Recipe, RecipesService } from './recipes.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

interface DishForm {
  date: string;
  meal: MenuMeal;
  byRecipe: boolean;
  name: string;
  kcal: string;
}

/**
 * Menú semanal del grupo activo: platos por día y comida (receta o texto con kcal), quién come cada uno (cada persona
 * marca lo suyo), "Copiar a mi registro" y la lista de compras. /bienestar/nutricion/menu
 */
@Component({
  selector: 'oh-menu-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    WellnessPracticeBannerComponent,
    NutritionTabsComponent,
    AvatarComponent,
    MenuShoppingComponent,
  ],
  templateUrl: './menu.page.html',
  styleUrls: ['./menu.page.scss', './menu-dish.scss'],
})
export class MenuPage {
  protected readonly families = inject(FamiliesService);
  private readonly service = inject(MenuService);
  private readonly recipesService = inject(RecipesService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dish');
  private readonly shoppingDialog = viewChild(MenuShoppingComponent);

  protected readonly family = this.families.active;
  protected readonly week = signal<MenuWeek | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error' | 'none'>('loading');
  protected readonly busy = signal(false);
  private readonly me = computed(() => this.auth.user()?.id ?? '');

  constructor() {
    if (this.families.families() === null) void this.families.load().catch(() => undefined);
    // Al cambiar de grupo se carga su semana
    effect(() => {
      const f = this.family();
      if (this.families.families() === null) return;
      untracked(() => {
        if (f) void this.load(this.week()?.start ?? null);
        else this.state.set('none');
      });
    });
  }

  protected async load(start: string | null): Promise<void> {
    const f = this.family();
    if (!f) return;
    if (!this.week()) this.state.set('loading');
    try {
      this.week.set(await this.service.week(f.id, start));
      this.state.set('ready');
    } catch (err) {
      // Con una semana en pantalla se queda esa y se avisa (p. ej. otra semana sin copia y sin conexión)
      if (this.week()) this.toast.show(this.i18n.error(toApiError(err).code));
      else this.state.set('error');
    }
  }

  protected go(weeks: number): void {
    const w = this.week();
    if (w) void this.load(plusDays(w.start, weeks * 7));
  }

  protected readonly rangeLabel = computed(() => {
    const w = this.week();
    if (!w) return '';
    const f = new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    return `${f.format(new Date(`${w.start}T00:00:00Z`))} – ${f.format(new Date(`${plusDays(w.start, 6)}T00:00:00Z`))}`;
  });

  protected readonly isThisWeek = computed(() => {
    const w = this.week();
    return !!w && w.today >= w.start && w.today <= plusDays(w.start, 6);
  });

  protected readonly days = computed(() => {
    const w = this.week();
    if (!w) return [];
    const f = new Intl.DateTimeFormat(this.i18n.locale(), {
      weekday: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return Array.from({ length: 7 }, (_, i) => {
      const date = plusDays(w.start, i);
      const items = w.items.filter((x) => x.date === date);
      return {
        date,
        label: f.format(new Date(`${date}T00:00:00Z`)),
        today: date === w.today,
        past: date < w.today,
        // Se puede anotar hasta mañana
        canCopy: date <= plusDays(w.today, 1) && items.some((x) => this.eats(x)),
        meals: w.meals
          .map((meal) => ({ meal, items: items.filter((x) => x.meal === meal) }))
          .filter((m) => m.items.length),
      };
    });
  });

  protected mealName(m: MenuMeal): string {
    return this.i18n.t(`wellness.recipes.tags.${m}`);
  }

  protected eats(item: MenuItem): boolean {
    return item.eaters.includes(this.me());
  }

  protected eaters(item: MenuItem) {
    const ids = new Set(item.eaters);
    return this.week()!.members.filter((m) => ids.has(m.id));
  }

  protected dishLine(item: MenuItem): string {
    const n = this.week()!.members.length;
    const who = this.i18n.t('wellness.menu.eatersOf', { n: item.eaters.length, total: n });
    return item.kcal === null
      ? who
      : `${this.i18n.t('wellness.menu.perServing', { kcal: item.kcal })} · ${who}`;
  }

  private async run(op: () => Promise<MenuWeek>): Promise<void> {
    this.busy.set(true);
    try {
      this.week.set(await op());
    } catch (err) {
      const e = toApiError(err);
      this.toast.show(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.menu.needsConnection')
          : this.i18n.error(e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected toggleEats(item: MenuItem): void {
    const f = this.family();
    if (f) void this.run(() => this.service.setEats(f.id, item.id, !this.eats(item)));
  }

  protected remove(item: MenuItem): void {
    const f = this.family();
    if (f) void this.run(() => this.service.removeItem(f.id, item.id));
  }

  protected async copy(date: string): Promise<void> {
    const f = this.family();
    if (!f) return;
    this.busy.set(true);
    try {
      const { added, skipped } = await this.service.copyDay(f.id, date);
      const msg = this.i18n.t('wellness.menu.copied', { n: added });
      this.toast.show(
        skipped ? `${msg} ${this.i18n.t('wellness.menu.copiedSkipped', { n: skipped })}` : msg,
        {
          actionLabel: this.i18n.t('wellness.menu.seeDay'),
          action: () =>
            void this.router.navigate(['/bienestar/nutricion'], { queryParams: { fecha: date } }),
        },
      );
    } catch (err) {
      const e = toApiError(err);
      this.toast.show(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.menu.needsConnection')
          : this.i18n.error(e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }

  // Plato: agregar o cambiar
  protected readonly editing = signal<string | null>(null);
  protected readonly form = signal<DishForm>({
    date: '',
    meal: 'lunch',
    byRecipe: true,
    name: '',
    kcal: '',
  });
  protected readonly recipe = signal<Recipe | null>(null);
  protected readonly recipes = signal<Recipe[]>([]);
  protected readonly recipeQuery = signal('');
  protected readonly formError = signal<string | null>(null);

  protected readonly shownRecipes = computed(() => {
    const words = fold(this.recipeQuery()).split(/\s+/).filter(Boolean);
    return this.recipes()
      .filter((r) => words.every((w) => fold(r.name).includes(w)))
      .slice(0, 30);
  });

  protected setForm(patch: Partial<DishForm>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }

  protected openDish(date: string, item?: MenuItem): void {
    this.editing.set(item?.id ?? null);
    this.formError.set(null);
    this.recipeQuery.set('');
    this.form.set({
      date,
      meal: item?.meal ?? 'lunch',
      byRecipe: item ? !!item.recipeId : true,
      name: item && !item.recipeId ? item.name : '',
      kcal: item && !item.recipeId && item.kcal !== null ? String(item.kcal) : '',
    });
    this.recipe.set(null);
    void this.recipesService
      .list()
      .then(({ recipes }) => {
        this.recipes.set(recipes);
        if (item?.recipeId) this.recipe.set(recipes.find((r) => r.id === item.recipeId) ?? null);
      })
      .catch(() => undefined);
    const el = this.dialog()?.nativeElement;
    if (el) openModal(el);
  }

  protected closeDish(): void {
    this.dialog()?.nativeElement.close();
  }

  protected async saveDish(): Promise<void> {
    const f = this.family();
    const v = this.form();
    if (!f) return;
    const kcal = v.kcal.trim() ? Math.round(Number(v.kcal.replace(',', '.'))) : null;
    const input: MenuItemInput = v.byRecipe
      ? { date: v.date, meal: v.meal, recipeId: this.recipe()?.id ?? null, name: null, kcal: null }
      : { date: v.date, meal: v.meal, recipeId: null, name: v.name.trim() || null, kcal };
    if (v.byRecipe ? !input.recipeId : !input.name) {
      this.formError.set(
        this.i18n.t(v.byRecipe ? 'wellness.menu.pickRecipe' : 'wellness.menu.nameRequired'),
      );
      return;
    }
    if (kcal !== null && !(kcal >= 0 && kcal <= 5000)) {
      this.formError.set(this.i18n.error('MENU_KCAL_INVALID'));
      return;
    }
    this.busy.set(true);
    try {
      this.week.set(
        await this.service.saveItem(f.id, this.editing() ?? crypto.randomUUID(), input),
      );
      this.closeDish();
    } catch (err) {
      const e = toApiError(err);
      this.formError.set(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.menu.needsConnection')
          : this.i18n.error(Object.values(e.fields)[0] ?? e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected openShopping(): void {
    this.shoppingDialog()?.open();
  }
}
