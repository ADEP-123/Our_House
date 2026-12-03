import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { fold } from '../exercises/muscles';
import { formatNumber } from '../units';
import type { RecipeIngredient } from './food-calc';
import { FoodEntry, FoodsService, foodEntry, genericEntry } from './foods.service';

/**
 * Elegir un ingrediente: buscar en genéricos y mis alimentos (vacío: recientes y favoritos), luego la cantidad con una
 * porción × veces o en gramos. Emite el ingrediente con sus valores por 100 (para la vista previa).
 */
@Component({
  selector: 'oh-ingredient-picker',
  imports: [TPipe],
  template: `
    @if (picked(); as e) {
      <div class="amount">
        <p class="name">
          <strong>{{ e.name }}</strong>
          <button type="button" class="oh-btn oh-btn--text" (click)="picked.set(null)">
            {{ 'wellness.recipes.change' | t }}
          </button>
        </p>
        <div class="chips" role="group" [attr.aria-label]="'wellness.nutrition.howMuch' | t">
          @for (p of e.portions; track $index) {
            <button
              type="button"
              class="chip"
              [attr.aria-pressed]="portion() === $index"
              (click)="portion.set($index)"
            >
              {{ p.name }} <small>{{ p.g }} {{ e.basis }}</small>
            </button>
          }
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="portion() === -1"
            (click)="portion.set(-1)"
          >
            {{ e.basis }}
          </button>
        </div>
        <div class="row">
          <label>
            <span class="oh-sr-only">{{ 'wellness.recipes.quantity' | t }}</span>
            <input
              class="oh-input"
              type="number"
              inputmode="decimal"
              min="0"
              [value]="qty()"
              (input)="qty.set($any($event.target).value)"
            />
          </label>
          <span>{{ portion() === -1 ? e.basis : '× ' + e.portions[portion()]?.name }}</span>
          <button
            type="button"
            class="oh-btn oh-btn--filled"
            [disabled]="!grams()"
            (click)="add(e)"
          >
            {{ 'wellness.recipes.addIt' | t: { n: num(grams()), unit: e.basis } }}
          </button>
        </div>
      </div>
    } @else {
      <input
        class="oh-input"
        type="search"
        autocomplete="off"
        [attr.aria-label]="'wellness.nutrition.search' | t"
        [placeholder]="'wellness.nutrition.searchPlaceholder' | t"
        [value]="query()"
        (input)="query.set($any($event.target).value)"
      />
      @if (!query().trim() && suggestions().length) {
        <p class="hint">{{ 'wellness.recipes.suggested' | t }}</p>
      }
      <ul class="options">
        @for (e of shown(); track e.ref) {
          <li>
            <button type="button" (click)="pick(e)">
              <span>{{ e.name }}</span>
              <small>{{ e.kcal }} kcal / 100 {{ e.basis }}</small>
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
      padding: 12px;
      border: 1px dashed var(--oh-border-strong);
      border-radius: var(--oh-radius);
    }
    .hint {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--oh-text-muted);
    }
    .options {
      margin: 0;
      padding: 0;
      list-style: none;
      max-height: 280px;
      overflow-y: auto;
    }
    .options button {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 10px 6px;
      border: 0;
      border-bottom: 1px solid var(--oh-border);
      background: transparent;
      color: var(--oh-text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .options small,
    .chip small {
      color: var(--oh-text-muted);
    }
    .name {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 0;
    }
    .amount {
      display: grid;
      gap: 10px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      min-height: 34px;
      padding: 0 12px;
      border: 1px solid var(--oh-border-strong);
      border-radius: 999px;
      background: transparent;
      color: var(--oh-text);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
    }
    .chip[aria-pressed='true'] {
      border-color: var(--oh-primary);
      background: var(--oh-primary-soft);
      color: var(--oh-primary);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .row input {
      width: 90px;
    }
  `,
})
export class IngredientPickerComponent implements OnInit {
  readonly added = output<RecipeIngredient>();
  private readonly foods = inject(FoodsService);
  private readonly i18n = inject(I18n);

  private readonly entries = signal<FoodEntry[]>([]);
  private readonly favorites = signal<string[]>([]);
  private readonly recent = signal<string[]>([]);
  protected readonly query = signal('');
  protected readonly picked = signal<FoodEntry | null>(null);
  /** Índice de la porción elegida; -1 = gramos */
  protected readonly portion = signal(-1);
  protected readonly qty = signal('1');

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  /** Vuelve a leer mis alimentos (por ejemplo, después de guardar uno escaneado) */
  async reload(): Promise<void> {
    const locale = this.i18n.locale();
    const [view, generic] = await Promise.all([
      this.foods.list().catch(() => null),
      this.foods.generics(),
    ]);
    this.entries.set([
      ...(view?.foods ?? []).map(foodEntry),
      ...generic
        .map((g) => genericEntry(g, locale))
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    ]);
    this.favorites.set(view?.favorites ?? []);
    this.recent.set(view?.recent ?? []);
  }

  /** Sin buscar: recientes y favoritos */
  protected readonly suggestions = computed(() => {
    const byRef = new Map(this.entries().map((e) => [e.ref, e]));
    const refs = [...new Set([...this.recent(), ...this.favorites()])];
    return refs.map((r) => byRef.get(r)).filter((e): e is FoodEntry => !!e);
  });

  protected readonly shown = computed(() => {
    const words = fold(this.query()).split(/\s+/).filter(Boolean);
    if (!words.length) return this.suggestions();
    return this.entries()
      .filter((e) => words.every((w) => e.search.includes(w)))
      .slice(0, 30);
  });

  protected readonly grams = computed(() => {
    const e = this.picked();
    const q = Number(this.qty().replace(',', '.'));
    if (!e || !(q > 0)) return 0;
    const p = this.portion();
    return Math.round((p === -1 ? q : q * e.portions[p]!.g) * 10) / 10;
  });

  protected num(v: number): string {
    return formatNumber(v, this.i18n.locale(), 1);
  }

  /** Abre la cantidad de un alimento por su referencia; false si no está */
  select(ref: string): boolean {
    const e = this.entries().find((x) => x.ref === ref);
    if (e) this.pick(e);
    return !!e;
  }

  protected pick(e: FoodEntry): void {
    this.picked.set(e);
    this.portion.set(e.portions.length ? 0 : -1);
    this.qty.set(e.portions.length ? '1' : '100');
  }

  protected add(e: FoodEntry): void {
    const p = this.portion();
    const q = this.qty().trim();
    this.added.emit({
      ref: e.ref,
      name: e.name,
      basis: e.basis,
      amount: this.grams(),
      label: p === -1 ? null : `${q} × ${e.portions[p]!.name}`.slice(0, 40),
      kcal: e.kcal,
      protein: e.protein,
      carbs: e.carbs,
      fat: e.fat,
      fiber: e.fiber,
      sugar: e.sugar,
      sodium: e.sodium,
    });
    this.picked.set(null);
    this.query.set('');
  }
}
