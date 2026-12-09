import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { formatNumber } from '../units';
import { kcalOfMacros } from './food-calc';
import { MealDef, NutritionLogService, NutritionSettings } from './nutrition-log.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

type Macro = 'protein' | 'carbs' | 'fat';

/**
 * Ajustes del registro: comidas del día (de 3 a 6, con nombre), metas de macros en gramos con las kcal en vivo y
 * "Volver a las recomendadas", meta de agua y el tamaño del vaso y la botella. /bienestar/nutricion/ajustes
 */
@Component({
  selector: 'oh-nutrition-settings-page',
  imports: [RouterLink, TPipe, WellnessPracticeBannerComponent],
  templateUrl: './nutrition-settings.page.html',
  styleUrl: './nutrition-settings.page.scss',
})
export class NutritionSettingsPage implements OnInit {
  private readonly service = inject(NutritionLogService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly settings = signal<NutritionSettings | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly meals = signal<MealDef[]>([]);
  private readonly mealsTouched = signal(false);
  protected readonly grams = signal<Record<Macro, string>>({ protein: '', carbs: '', fat: '' });
  /** Metas propias (si no, se usan las del perfil) */
  protected readonly own = signal(false);
  protected readonly waterMl = signal('');
  protected readonly glassMl = signal('250');
  protected readonly bottleMl = signal('500');
  protected readonly macroKeys: Macro[] = ['protein', 'carbs', 'fat'];

  async ngOnInit(): Promise<void> {
    try {
      const s = await this.service.settings();
      this.settings.set(s);
      this.meals.set(s.meals.map((m) => ({ ...m })));
      this.own.set(s.own);
      this.fillGrams(s.own ? s.target : s.recommended);
      this.waterMl.set(s.waterMl === null ? '' : String(s.waterMl));
      this.glassMl.set(String(s.glassMl));
      this.bottleMl.set(String(s.bottleMl));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private fillGrams(t: NutritionSettings['target']): void {
    this.grams.set({
      protein: t ? String(t.protein) : '',
      carbs: t ? String(t.carbs) : '',
      fat: t ? String(t.fat) : '',
    });
  }

  protected num(v: number): string {
    return formatNumber(v, this.i18n.locale(), 0);
  }

  protected macroName(m: Macro): string {
    return this.i18n.t(`wellness.energy.${m}`);
  }

  // Comidas
  protected renameMeal(i: number, name: string): void {
    this.meals.update((list) => list.map((m, j) => (j === i ? { ...m, name } : m)));
    this.mealsTouched.set(true);
  }

  protected addMeal(): void {
    this.meals.update((list) => [
      ...list,
      { id: `m${Date.now().toString(36)}`, name: this.i18n.t('wellness.log.newMeal') },
    ]);
    this.mealsTouched.set(true);
  }

  protected removeMeal(i: number): void {
    this.meals.update((list) => list.filter((_, j) => j !== i));
    this.mealsTouched.set(true);
  }

  // Macros
  private readonly parsed = computed(() => {
    const g = this.grams();
    const p = (v: string) => (/^\d{1,4}$/.test(v.trim()) ? Number(v) : null);
    return { protein: p(g.protein), carbs: p(g.carbs), fat: p(g.fat) };
  });

  protected readonly kcal = computed(() => {
    const { protein, carbs, fat } = this.parsed();
    return protein === null || carbs === null || fat === null
      ? null
      : kcalOfMacros(protein, carbs, fat);
  });

  protected setGram(m: Macro, value: string): void {
    this.grams.update((g) => ({ ...g, [m]: value }));
    this.own.set(true);
  }

  protected backToRecommended(): void {
    this.own.set(false);
    this.fillGrams(this.settings()?.recommended ?? null);
  }

  protected async save(): Promise<void> {
    const s = this.settings();
    if (!s) return;
    const int = (v: string) => (v.trim() ? Math.round(Number(v)) : null);
    const g = this.parsed();
    if (this.own() && !s.habits && this.kcal() === null) {
      this.error.set(this.i18n.t('wellness.log.macrosAll'));
      return;
    }
    const own = this.own() && !s.habits;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.service.saveSettings({
        meals:
          this.mealsTouched() || s.custom
            ? this.meals().map((m) => ({ ...m, name: m.name.trim() }))
            : null,
        proteinG: own ? g.protein : null,
        carbsG: own ? g.carbs : null,
        fatG: own ? g.fat : null,
        waterMl: int(this.waterMl()),
        glassMl: int(this.glassMl()) ?? 250,
        bottleMl: int(this.bottleMl()) ?? 500,
      });
      this.toast.show(this.i18n.t('wellness.log.settingsSaved'));
      await this.router.navigateByUrl('/bienestar/nutricion');
    } catch (err) {
      const e = toApiError(err);
      this.error.set(
        e.code === 'VALIDATION'
          ? this.i18n.t('wellness.log.settingsInvalid')
          : e.code === 'NETWORK'
            ? this.i18n.t('wellness.log.needsConnection')
            : this.i18n.error(e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
