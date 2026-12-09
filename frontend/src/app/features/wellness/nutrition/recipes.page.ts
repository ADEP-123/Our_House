import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { fold } from '../exercises/muscles';
import { formatNumber } from '../units';
import { WellnessNavComponent } from '../wellness-nav.component';
import { RECIPE_TAGS, type RecipeTag } from './food-calc';
import { MacroBarComponent } from './macro-bar.component';
import { NutritionTabsComponent } from './nutrition-tabs.component';
import { Recipe, RecipesService } from './recipes.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

/**
 * Recetas: las mías primero y las que comparten las personas de mis grupos. Búsqueda sin tildes, "Mías" y
 * etiquetas (desayuno, almuerzo, cena, merienda, vegetariana, sin gluten). /bienestar/nutricion/recetas
 */
@Component({
  selector: 'oh-recipes-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    NutritionTabsComponent,
    MacroBarComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './recipes.page.html',
  styleUrl: './foods.page.scss',
})
export class RecipesPage implements OnInit {
  private readonly service = inject(RecipesService);
  private readonly i18n = inject(I18n);

  protected readonly tags = RECIPE_TAGS;
  protected readonly recipes = signal<Recipe[]>([]);
  protected readonly offline = signal(false);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly query = signal('');
  protected readonly onlyMine = signal(false);
  protected readonly tag = signal<RecipeTag | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const { recipes, offline } = await this.service.list();
      this.recipes.set(recipes);
      this.offline.set(offline);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected readonly shown = computed(() => {
    const words = fold(this.query()).split(/\s+/).filter(Boolean);
    const tag = this.tag();
    return this.recipes().filter(
      (r) =>
        words.every((w) => fold(r.name).includes(w)) &&
        (!this.onlyMine() || r.mine) &&
        (!tag || r.tags.includes(tag)),
    );
  });

  protected tagName(t: RecipeTag): string {
    return this.i18n.t(`wellness.recipes.tags.${t}`);
  }

  protected line(r: Recipe): string {
    const f = (v: number) => formatNumber(v, this.i18n.locale(), 1);
    return this.i18n.t('wellness.recipes.perServing', {
      kcal: Math.round(r.kcal),
      p: f(r.protein),
      c: f(r.carbs),
      f: f(r.fat),
    });
  }
}
