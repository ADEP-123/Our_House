import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { openModal } from '../../../shared/modal';
import { plusDays } from '../fitness-calc';
import { fold } from '../exercises/muscles';
import { formatNumber } from '../units';
import { BarcodeScannerComponent } from './barcode-scanner.component';
import { scaleNutrients, sumNutrients, type RecipeIngredient } from './food-calc';
import { FoodsService } from './foods.service';
import { IngredientPickerComponent } from './ingredient-picker.component';
import { DayView, LogItem, NutritionLogService, SavedMeal, toItem } from './nutrition-log.service';
import { offByBarcode } from './off';
import { Recipe, RecipesService } from './recipes.service';

export type AddMode = 'foods' | 'scan' | 'recipes' | 'quick' | 'saved' | 'copy';
const MODES: AddMode[] = ['foods', 'scan', 'recipes', 'quick', 'saved', 'copy'];

/**
 * Anotar en una comida: alimentos (recientes y favoritos sin buscar), escanear, recetas por porción o gramos,
 * "Solo calorías", comidas guardadas y repetir una comida de otro día. Se queda abierto para anotar varias cosas.
 */
@Component({
  selector: 'oh-log-add',
  imports: [TPipe, IngredientPickerComponent, BarcodeScannerComponent],
  templateUrl: './log-add.component.html',
  styleUrl: './log-add.component.scss',
})
export class LogAddComponent {
  readonly day = input.required<DayView>();
  /** Lo que se anota en la comida abierta */
  readonly added = output<LogItem[]>();
  /** Comida familiar: a quiénes avisar de la receta que se anotó */
  readonly shared = output<{ recipeId: string; to: string[] }>();
  private readonly log = inject(NutritionLogService);
  private readonly foods = inject(FoodsService);
  private readonly recipesService = inject(RecipesService);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly picker = viewChild(IngredientPickerComponent);

  protected readonly modes = MODES;
  protected readonly mode = signal<AddMode>('foods');
  protected readonly mealId = signal('');
  protected readonly status = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly mealName = computed(
    () => this.day().meals.find((m) => m.id === this.mealId())?.name ?? '',
  );

  open(mealId: string, mode: AddMode = 'foods'): void {
    this.mealId.set(mealId);
    this.status.set(null);
    this.error.set(null);
    this.setMode(mode);
    openModal(this.dialog().nativeElement);
  }

  protected close(): void {
    this.dialog().nativeElement.close();
    this.mode.set('foods');
  }

  protected modeLabel(m: AddMode): string {
    return this.i18n.t(`wellness.log.modes.${m}`);
  }

  protected setMode(m: AddMode): void {
    this.mode.set(m);
    this.error.set(null);
    if (m === 'recipes' && !this.recipes().length) void this.loadRecipes();
    if (m === 'saved') void this.loadSaved();
    if (m === 'copy') void this.loadCopy(plusDays(this.day().date, -1));
  }

  protected num(v: number, digits = 0): string {
    return formatNumber(v, this.i18n.locale(), digits);
  }

  private emit(items: LogItem[], name: string): void {
    if (!items.length) return;
    this.added.emit(items);
    const kcal = items.reduce((s, i) => s + i.kcal, 0);
    this.status.set(this.i18n.t('wellness.log.addedStatus', { name, kcal: this.num(kcal) }));
  }

  // Alimentos
  protected fromFood(i: RecipeIngredient): void {
    const item: LogItem = {
      kind: 'food',
      ref: i.ref,
      name: i.name.slice(0, 80),
      amount: i.amount,
      unit: i.basis,
      label: i.label,
      ...scaleNutrients(i, i.amount),
    };
    this.emit([item], item.name);
  }

  // Escanear: mis alimentos, luego Open Food Facts (se guarda como alimento propio); si falta algo, al formulario
  protected readonly code = signal('');
  protected readonly scanning = signal(true);

  protected async lookup(raw: string): Promise<void> {
    const code = raw.replace(/\D/g, '');
    this.scanning.set(false);
    this.code.set(code);
    this.error.set(null);
    if (!/^\d{6,14}$/.test(code)) {
      this.error.set(this.i18n.error('FOOD_BARCODE_INVALID'));
      return;
    }
    this.busy.set(true);
    try {
      let food = (await this.foods.list()).foods.find((f) => f.barcode === code);
      if (!food) {
        const found = await offByBarcode(code, this.i18n.locale());
        if (!found || found.incomplete) {
          // shortcut: el formulario de alimento no vuelve al registro; se regresa con la pestaña Hoy
          this.close();
          await this.router.navigate(['/bienestar/nutricion/alimentos/nuevo'], {
            state: found ? { candidate: found } : { barcode: code },
          });
          return;
        }
        const { incomplete: _i, ...input } = found;
        food = await this.foods.create({ ...input, shared: false });
      }
      const ref = `food:${food.id}`;
      this.mode.set('foods');
      // El buscador se vuelve a crear al cambiar de modo: se espera a que lea mis alimentos
      setTimeout(
        () =>
          void this.picker()
            ?.reload()
            .then(() => this.picker()?.select(ref)),
      );
    } catch (err) {
      // Sin status: falló Open Food Facts o la red; con status: el servidor rechazó el alimento
      const e = toApiError(err);
      this.error.set(
        e.status ? this.i18n.error(e.code) : this.i18n.t('wellness.nutrition.offError'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected rescan(): void {
    this.scanning.set(true);
    this.error.set(null);
  }

  // Recetas
  protected readonly recipes = signal<Recipe[]>([]);
  protected readonly recipeQuery = signal('');
  protected readonly recipe = signal<Recipe | null>(null);
  protected readonly servings = signal('1');
  protected readonly byGrams = signal(false);

  private async loadRecipes(): Promise<void> {
    try {
      this.recipes.set((await this.recipesService.list()).recipes);
    } catch {
      this.error.set(this.i18n.t('wellness.recipes.loadError'));
    }
  }

  protected readonly shownRecipes = computed(() => {
    const words = fold(this.recipeQuery()).split(/\s+/).filter(Boolean);
    return this.recipes().filter((r) => words.every((w) => fold(r.name).includes(w)));
  });

  /** Personas elegidas en "Comieron contigo" */
  protected readonly with = signal<string[]>([]);

  protected toggleWith(id: string): void {
    this.with.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  protected pickRecipe(r: Recipe): void {
    this.recipe.set(r);
    this.with.set([]);
    this.byGrams.set(false);
    this.servings.set('1');
  }

  private readonly qty = computed(() => {
    const n = Number(this.servings().replace(',', '.'));
    return n > 0 && n <= (this.byGrams() ? 10000 : 50) ? n : 0;
  });

  /** Valores de lo elegido: porciones o gramos de la receta cocinada */
  protected readonly recipeValues = computed(() => {
    const r = this.recipe();
    const q = this.qty();
    if (!r || !q) return null;
    return scaleNutrients(
      r,
      this.byGrams() && r.cookedG ? ((r.servings * q) / r.cookedG) * 100 : q * 100,
    );
  });

  protected setByGrams(on: boolean): void {
    const r = this.recipe();
    this.byGrams.set(on);
    this.servings.set(on && r?.cookedG ? String(Math.round(r.cookedG / r.servings)) : '1');
  }

  protected addRecipe(): void {
    const r = this.recipe();
    const v = this.recipeValues();
    if (!r || !v) return;
    this.emit(
      [
        {
          kind: 'recipe',
          ref: `recipe:${r.id}`,
          name: r.name.slice(0, 80),
          amount: this.qty(),
          unit: this.byGrams() ? 'g' : 'serving',
          label: null,
          ...v,
        },
      ],
      r.name,
    );
    if (this.with().length) this.shared.emit({ recipeId: r.id, to: this.with() });
    this.recipe.set(null);
  }

  // Solo calorías
  protected readonly quick = signal({ name: '', kcal: '', protein: '', carbs: '', fat: '' });

  protected setQuick(key: 'name' | 'kcal' | 'protein' | 'carbs' | 'fat', value: string): void {
    this.quick.update((q) => ({ ...q, [key]: value }));
  }

  private n(v: string): number {
    const x = Number(v.replace(',', '.'));
    return x > 0 ? Math.round(x * 10) / 10 : 0;
  }

  protected readonly quickValid = computed(() => {
    const q = this.quick();
    return q.name.trim().length > 0 && this.n(q.kcal) > 0 && this.n(q.kcal) <= 10000;
  });

  protected addQuick(): void {
    const q = this.quick();
    if (!this.quickValid()) return;
    const name = q.name.trim().slice(0, 80);
    this.emit(
      [
        {
          kind: 'quick',
          ref: null,
          name,
          amount: null,
          unit: null,
          label: null,
          kcal: Math.round(this.n(q.kcal)),
          protein: this.n(q.protein),
          carbs: this.n(q.carbs),
          fat: this.n(q.fat),
          fiber: null,
          sugar: null,
          sodium: null,
        },
      ],
      name,
    );
    this.quick.set({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  }

  // Comidas guardadas
  protected readonly saved = signal<SavedMeal[] | null>(null);

  private async loadSaved(): Promise<void> {
    try {
      this.saved.set(await this.log.savedMeals());
    } catch {
      this.saved.set([]);
      this.error.set(this.i18n.t('wellness.log.savedError'));
    }
  }

  protected kcalOf(items: LogItem[]): string {
    return this.num(sumNutrients(items).kcal);
  }

  protected addSaved(m: SavedMeal): void {
    this.emit(m.items, m.name);
  }

  protected async removeSaved(m: SavedMeal): Promise<void> {
    try {
      this.saved.set(await this.log.removeSavedMeal(m.id));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  // Repetir de otro día
  protected readonly copyDate = signal('');
  protected readonly copyDay = signal<DayView | null>(null);

  protected async loadCopy(date: string): Promise<void> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    this.copyDate.set(date);
    this.copyDay.set(null);
    try {
      this.copyDay.set(await this.log.day(date));
    } catch {
      this.error.set(this.i18n.t('wellness.log.loadError'));
    }
  }

  protected readonly copyMeals = computed(() => {
    const d = this.copyDay();
    if (!d) return [];
    return d.meals
      .map((m) => ({ ...m, entries: d.entries.filter((e) => e.meal === m.id) }))
      .filter((m) => m.entries.length);
  });

  protected copyMeal(m: { name: string; entries: DayView['entries'] }): void {
    this.emit(m.entries.map(toItem), m.name);
  }
}
