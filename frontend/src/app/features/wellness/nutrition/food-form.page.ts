import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { NUTRIENT_KEYS, foodWarnings, per100, type FoodWarning, type Nutrients } from './food-calc';
import { FoodCandidate, FoodInput, FoodSource, FoodsService } from './foods.service';
import { MacroBarComponent } from './macro-bar.component';

type Key = (typeof NUTRIENT_KEYS)[number];
const REQUIRED: Key[] = ['kcal', 'protein', 'carbs', 'fat'];

/**
 * Crear o editar un alimento propio. Llega lleno desde USDA, Open Food Facts o el escáner (history.state.candidate)
 * para revisarlo antes de guardar. Los valores se escriben por 100 g/ml o tal como vienen en la etiqueta, por porción
 * (se pasan a 100 y la porción queda guardada). Avisos de calidad en vivo.
 * /bienestar/nutricion/alimentos/nuevo y /bienestar/nutricion/alimentos/:foodId/editar
 */
@Component({
  selector: 'oh-food-form-page',
  imports: [RouterLink, TPipe, MacroBarComponent],
  templateUrl: './food-form.page.html',
  styleUrl: './food-form.page.scss',
})
export class FoodFormPage implements OnInit {
  private readonly service = inject(FoodsService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly keys = NUTRIENT_KEYS;
  protected readonly foodId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  /** Vino de USDA u Open Food Facts con datos incompletos */
  protected readonly incomplete = signal(false);

  protected readonly name = signal('');
  protected readonly brand = signal('');
  protected readonly basis = signal<'g' | 'ml'>('g');
  /** Los valores escritos son por 100 o por una porción de la etiqueta */
  protected readonly perPortion = signal(false);
  protected readonly labelName = signal('');
  protected readonly labelAmount = signal('');
  protected readonly values = signal<Record<Key, string>>({
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    sugar: '',
    sodium: '',
  });
  protected readonly portions = signal<{ name: string; g: string }[]>([]);
  protected readonly barcode = signal('');
  protected readonly shared = signal(false);
  private source: FoodSource = 'manual';
  private sourceRef: string | null = null;
  private scores: Pick<FoodCandidate, 'nutriscore' | 'nova'> = { nutriscore: null, nova: null };

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('foodId');
    if (id) {
      this.foodId.set(id);
      this.loading.set(true);
      try {
        this.fill(await this.service.get(id));
      } catch (err) {
        this.error.set(this.i18n.error(toApiError(err).code));
      } finally {
        this.loading.set(false);
      }
      return;
    }
    const state = history.state as { candidate?: FoodCandidate; barcode?: string };
    if (state.candidate) {
      this.fill(state.candidate);
      this.source = state.candidate.source;
      this.sourceRef = state.candidate.sourceRef;
      this.incomplete.set(state.candidate.incomplete);
    } else if (state.barcode) {
      this.barcode.set(state.barcode);
    }
  }

  private fill(f: Omit<FoodInput, 'source' | 'sourceRef' | 'shared'> & { shared?: boolean }): void {
    this.name.set(f.name);
    this.brand.set(f.brand ?? '');
    this.basis.set(f.basis);
    this.values.set(
      Object.fromEntries(
        NUTRIENT_KEYS.map((k) => [k, f[k] === null ? '' : String(f[k])]),
      ) as Record<Key, string>,
    );
    this.portions.set(f.portions.map((p) => ({ name: p.name, g: String(p.g) })));
    this.barcode.set(f.barcode ?? '');
    this.shared.set(!!f.shared);
    this.scores = { nutriscore: f.nutriscore, nova: f.nova };
  }

  protected readonly unit = computed(() => this.basis());

  /** Valores por 100 ya convertidos (para la vista previa, los avisos y guardar); null si falta uno obligatorio */
  protected readonly per100 = computed<Nutrients | null>(() => {
    const v = this.values();
    const read = (k: Key) => (v[k].trim() === '' ? null : Number(v[k].replace(',', '.')));
    const n = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, read(k)])) as Record<
      Key,
      number | null
    >;
    if (REQUIRED.some((k) => n[k] === null || Number.isNaN(n[k]))) return null;
    const base = n as Nutrients;
    if (!this.perPortion()) return base;
    const amount = Number(this.labelAmount().replace(',', '.'));
    return amount > 0 ? per100(base, amount) : null;
  });

  protected readonly warnings = computed<FoodWarning[]>(() => {
    const n = this.per100();
    return n ? foodWarnings(n) : [];
  });

  protected warningText(w: FoodWarning): string {
    return this.i18n.t(`wellness.nutrition.warnings.${w}`);
  }

  protected label(k: Key): string {
    return this.i18n.t(`wellness.nutrition.fields.${k}`);
  }

  protected setValue(k: Key, v: string): void {
    this.values.update((all) => ({ ...all, [k]: v }));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected addPortion(): void {
    this.portions.update((list) => [...list, { name: '', g: '' }]);
  }

  protected setPortion(i: number, patch: Partial<{ name: string; g: string }>): void {
    this.portions.update((list) => list.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  }

  protected removePortion(i: number): void {
    this.portions.update((list) => list.filter((_, n) => n !== i));
  }

  protected fieldError(name: string): string | null {
    const code = this.fieldErrors()[name];
    return code ? this.i18n.error(code) : null;
  }

  protected async save(): Promise<void> {
    const missing: Record<string, string> = {};
    if (!this.name().trim()) missing['name'] = 'FOOD_NAME_REQUIRED';
    for (const k of REQUIRED)
      if (this.values()[k].trim() === '') missing[k] = 'FOOD_VALUE_REQUIRED';
    if (this.perPortion() && !(Number(this.labelAmount().replace(',', '.')) > 0))
      missing['labelAmount'] = 'FOOD_PORTION_INVALID';
    const n = this.per100();
    if (Object.keys(missing).length || !n) {
      this.fieldErrors.set(Object.keys(missing).length ? missing : { kcal: 'FOOD_VALUE_INVALID' });
      return;
    }
    const portions = this.portions()
      .filter((p) => p.name.trim() || p.g.trim())
      .map((p) => ({ name: p.name.trim(), g: Number(p.g.replace(',', '.')) }));
    if (this.perPortion()) {
      const g = Number(this.labelAmount().replace(',', '.'));
      if (!portions.some((p) => p.g === g))
        portions.unshift({
          name: this.labelName().trim() || this.i18n.t('wellness.nutrition.portion'),
          g,
        });
    }
    const input: FoodInput = {
      ...n,
      name: this.name().trim(),
      brand: this.brand().trim() || null,
      basis: this.basis(),
      portions,
      barcode: this.barcode().trim() || null,
      shared: this.shared(),
      source: this.source,
      sourceRef: this.sourceRef,
      ...this.scores,
    };
    this.busy.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      const id = this.foodId();
      const saved = id ? await this.service.update(id, input) : await this.service.create(input);
      this.toast.show(this.i18n.t('wellness.nutrition.saved'));
      await this.router.navigate(['/bienestar/nutricion/alimentos', saved.id], { replaceUrl: !id });
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'VALIDATION') this.fieldErrors.set(e.fields);
      else this.error.set(this.i18n.error(e.code));
    } finally {
      this.busy.set(false);
    }
  }
}
