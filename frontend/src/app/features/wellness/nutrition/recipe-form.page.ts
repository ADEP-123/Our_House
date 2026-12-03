import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { formatNumber } from '../units';
import {
  NUTRIENT_KEYS,
  RECIPE_TAGS,
  recipePerServing,
  type Nutrients,
  type RecipeIngredient,
  type RecipeTag,
} from './food-calc';
import { IngredientPickerComponent } from './ingredient-picker.component';
import { MacroBarComponent } from './macro-bar.component';
import { RecipeInput, RecipesService } from './recipes.service';

type Key = (typeof NUTRIENT_KEYS)[number];

/**
 * Crear o editar una receta: por ingredientes (la app suma y muestra la porción en vivo) o con los totales por porción
 * escritos. Porciones, peso cocinado opcional, etiquetas, preparación y compartir.
 * /bienestar/nutricion/recetas/nueva y /bienestar/nutricion/recetas/:recipeId/editar
 */
@Component({
  selector: 'oh-recipe-form-page',
  imports: [RouterLink, TPipe, IngredientPickerComponent, MacroBarComponent],
  templateUrl: './recipe-form.page.html',
  styleUrls: ['./food-form.page.scss', './recipe-form.page.scss'],
})
export class RecipeFormPage implements OnInit {
  private readonly service = inject(RecipesService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly keys = NUTRIENT_KEYS;
  protected readonly tags = RECIPE_TAGS;
  protected readonly recipeId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly adding = signal(false);

  protected readonly name = signal('');
  protected readonly mode = signal<'ingredients' | 'totals'>('ingredients');
  protected readonly servings = signal('4');
  protected readonly cookedG = signal('');
  protected readonly ingredients = signal<RecipeIngredient[]>([]);
  protected readonly totals = signal<Record<Key, string>>({
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    sugar: '',
    sodium: '',
  });
  protected readonly chosenTags = signal<RecipeTag[]>([]);
  protected readonly instructions = signal('');
  protected readonly shared = signal(false);

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('recipeId');
    if (!id) return;
    this.recipeId.set(id);
    this.loading.set(true);
    try {
      const { recipe: r } = await this.service.get(id);
      this.name.set(r.name);
      this.mode.set(r.mode);
      this.servings.set(String(r.servings));
      this.cookedG.set(r.cookedG ? String(r.cookedG) : '');
      this.ingredients.set(r.ingredients);
      if (r.mode === 'totals')
        this.totals.set(
          Object.fromEntries(
            NUTRIENT_KEYS.map((k) => [k, r[k] === null ? '' : String(r[k])]),
          ) as Record<Key, string>,
        );
      this.chosenTags.set(r.tags);
      this.instructions.set(r.instructions ?? '');
      this.shared.set(r.shared);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  private readonly servingsN = computed(() => Number(this.servings().replace(',', '.')));

  /** Vista previa por porción (modo ingredientes) */
  protected readonly preview = computed<Nutrients | null>(() => {
    const n = this.servingsN();
    return this.mode() === 'ingredients' && this.ingredients().length && n > 0
      ? recipePerServing(this.ingredients(), n)
      : null;
  });

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected label(k: Key): string {
    return this.i18n.t(`wellness.nutrition.fields.${k}`);
  }

  protected tagName(t: RecipeTag): string {
    return this.i18n.t(`wellness.recipes.tags.${t}`);
  }

  protected toggleTag(t: RecipeTag): void {
    this.chosenTags.update((list) =>
      list.includes(t) ? list.filter((x) => x !== t) : [...list, t],
    );
  }

  protected setTotal(k: Key, v: string): void {
    this.totals.update((all) => ({ ...all, [k]: v }));
  }

  protected add(i: RecipeIngredient): void {
    this.ingredients.update((list) => [...list, i]);
    this.adding.set(false);
  }

  protected setAmount(n: number, raw: string): void {
    const amount = Number(raw.replace(',', '.'));
    this.ingredients.update((list) =>
      list.map((i, x) => (x === n ? { ...i, amount: amount > 0 ? amount : 0, label: null } : i)),
    );
  }

  protected removeIngredient(n: number): void {
    this.ingredients.update((list) => list.filter((_, x) => x !== n));
  }

  protected num(v: number | null, digits = 1): string {
    return v === null ? '—' : formatNumber(v, this.i18n.locale(), digits);
  }

  protected fieldError(name: string): string | null {
    const code = this.fieldErrors()[name];
    return code ? this.i18n.error(code) : null;
  }

  protected async save(): Promise<void> {
    const missing: Record<string, string> = {};
    if (!this.name().trim()) missing['name'] = 'RECIPE_NAME_REQUIRED';
    if (!(this.servingsN() > 0 && this.servingsN() <= 100))
      missing['servings'] = 'RECIPE_SERVINGS_INVALID';
    if (this.mode() === 'ingredients' && !this.ingredients().length)
      missing['ingredients'] = 'RECIPE_INGREDIENTS_REQUIRED';
    if (Object.keys(missing).length) {
      this.fieldErrors.set(missing);
      return;
    }
    const read = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
    const cooked = read(this.cookedG());
    const totals = Object.fromEntries(
      NUTRIENT_KEYS.map((k) => [k, this.mode() === 'totals' ? read(this.totals()[k]) : null]),
    ) as Record<Key, number | null>;
    const input: RecipeInput = {
      ...totals,
      name: this.name().trim(),
      mode: this.mode(),
      servings: this.servingsN(),
      cookedG: cooked && cooked > 0 ? cooked : null,
      ingredients:
        this.mode() === 'ingredients'
          ? this.ingredients().map((i) => ({ ref: i.ref, amount: i.amount, label: i.label }))
          : [],
      tags: this.chosenTags(),
      instructions: this.instructions().trim() || null,
      shared: this.shared(),
    };
    this.busy.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      const id = this.recipeId();
      const saved = id ? await this.service.update(id, input) : await this.service.create(input);
      this.toast.show(this.i18n.t('wellness.recipes.saved'));
      await this.router.navigate(['/bienestar/nutricion/recetas', saved.id], { replaceUrl: !id });
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'VALIDATION') this.fieldErrors.set(e.fields);
      else this.error.set(this.i18n.error(e.code));
    } finally {
      this.busy.set(false);
    }
  }
}
