import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { formatNumber } from '../units';
import { scaleNutrients, type RecipeIngredient, type RecipeTag } from './food-calc';
import { MacroBarComponent } from './macro-bar.component';
import { Recipe, RecipesService } from './recipes.service';

/**
 * Ficha de una receta: valores por porción (o de los gramos cocinados que comas, si tiene peso total), ingredientes
 * que se ajustan al cambiar las porciones, preparación y etiquetas. Mía: editar o borrar; de otra persona: copiar.
 * /bienestar/nutricion/recetas/:recipeId
 */
@Component({
  selector: 'oh-recipe-page',
  imports: [RouterLink, TPipe, MacroBarComponent],
  templateUrl: './recipe.page.html',
  styleUrls: ['./food.page.scss', './recipe.page.scss'],
})
export class RecipePage implements OnInit {
  private readonly service = inject(RecipesService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly recipe = signal<Recipe | null>(null);
  protected readonly offline = signal(false);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  /** Porciones a preparar (cambia las cantidades de los ingredientes) */
  protected readonly servings = signal(1);
  /** "Por porción" o gramos cocinados */
  protected readonly grams = signal<number | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const { recipe, offline } = await this.service.get(
        this.route.snapshot.paramMap.get('recipeId')!,
      );
      this.recipe.set(recipe);
      this.offline.set(offline);
      this.servings.set(recipe.servings);
    } catch {
      this.missing.set(true);
    }
  }

  protected readonly factor = computed(() => this.servings() / (this.recipe()?.servings ?? 1));

  /** Por porción, o de los gramos cocinados elegidos */
  protected readonly values = computed(() => {
    const r = this.recipe();
    const g = this.grams();
    if (!r) return null;
    return g && r.cookedG
      ? scaleNutrients(r, ((r.servings * g) / r.cookedG) * 100)
      : scaleNutrients(r, 100);
  });

  protected readonly servingGrams = computed(() => {
    const r = this.recipe();
    return r?.cookedG ? Math.round(r.cookedG / r.servings) : null;
  });

  protected num(v: number | null, digits = 1): string {
    return v === null ? '—' : formatNumber(v, this.i18n.locale(), digits);
  }

  protected tagName(t: RecipeTag): string {
    return this.i18n.t(`wellness.recipes.tags.${t}`);
  }

  protected amount(i: RecipeIngredient): string {
    const scaled = i.amount * this.factor();
    const unit = `${this.num(scaled, scaled < 10 ? 1 : 0)} ${i.basis}`;
    return this.factor() === 1 && i.label ? `${i.label} · ${unit}` : unit;
  }

  protected step(delta: number): void {
    this.servings.update((n) => Math.min(100, Math.max(1, Math.round(n) + delta)));
  }

  protected setGrams(raw: string): void {
    const n = Number(raw.replace(',', '.'));
    this.grams.set(n > 0 ? n : null);
  }

  protected async copy(): Promise<void> {
    const r = this.recipe();
    if (!r) return;
    this.busy.set(true);
    try {
      const copy = await this.service.copy(r.id);
      this.toast.show(this.i18n.t('wellness.recipes.copied'));
      await this.router.navigate(['/bienestar/nutricion/recetas', copy.id]);
      this.recipe.set(copy);
      this.servings.set(copy.servings);
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const r = this.recipe();
    if (!r) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.nutrition.deleteTitle', { name: r.name }),
      message: this.i18n.t('wellness.recipes.deleteBody'),
      confirmLabel: this.i18n.t('wellness.custom.delete'),
      cancelLabel: this.i18n.t('wellness.measure.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.service.remove(r.id);
      this.toast.show(this.i18n.t('wellness.recipes.deleted'));
      await this.router.navigateByUrl('/bienestar/nutricion/recetas');
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
      this.busy.set(false);
    }
  }
}
