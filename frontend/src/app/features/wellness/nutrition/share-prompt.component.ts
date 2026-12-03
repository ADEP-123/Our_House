import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { scaleNutrients } from './food-calc';
import type { MealShare } from './nutrition-log.service';

/** Comida familiar: "Ana anotó Ajiaco en el almuerzo. ¿Cuánto comiste?" con porciones o gramos, o "No comí" */
@Component({
  selector: 'oh-share-prompt',
  imports: [TPipe],
  template: `
    <p class="ask">
      {{
        'wellness.share.ask'
          | t: { from: share().from, name: share().recipe.name, meal: mealName() }
      }}
    </p>
    <div class="row">
      <label>
        <span class="oh-sr-only">{{ 'wellness.recipes.quantity' | t }}</span>
        <input
          class="oh-input qty"
          type="number"
          inputmode="decimal"
          min="0"
          [step]="grams() ? 10 : 0.5"
          [value]="qty()"
          (input)="qty.set($any($event.target).value)"
        />
      </label>
      @if (share().recipe.cookedG) {
        <div class="seg" role="group" [attr.aria-label]="'wellness.nutrition.howMuch' | t">
          <button type="button" [attr.aria-pressed]="!grams()" (click)="setGrams(false)">
            {{ 'wellness.log.servingsWord' | t }}
          </button>
          <button type="button" [attr.aria-pressed]="grams()" (click)="setGrams(true)">g</button>
        </div>
      } @else {
        <span>{{ 'wellness.log.servingsWord' | t }}</span>
      }
      @if (kcal() !== null) {
        <span class="kcal">{{ kcal() }} kcal</span>
      }
    </div>
    <div class="actions">
      <button
        type="button"
        class="oh-btn oh-btn--filled"
        [disabled]="busy() || !amount()"
        (click)="answer.emit({ amount: amount(), unit: grams() ? 'g' : 'serving' })"
      >
        {{ 'wellness.log.add' | t }}
      </button>
      <button type="button" class="oh-btn oh-btn--text" [disabled]="busy()" (click)="skip.emit()">
        {{ 'wellness.share.skip' | t }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--oh-secondary);
      border-radius: var(--oh-radius-lg);
      background: var(--oh-secondary-soft);
    }
    .ask {
      margin: 0;
      font-weight: 600;
    }
    .row,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .qty {
      width: 96px;
    }
    .kcal {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .seg {
      display: inline-flex;
      padding: 3px;
      border: 1px solid var(--oh-border-strong);
      border-radius: 999px;
      background: var(--oh-surface);
    }
    .seg button {
      min-height: 30px;
      padding: 0 12px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--oh-text);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
    }
    .seg button[aria-pressed='true'] {
      background: var(--oh-primary);
      color: var(--oh-on-primary);
    }
  `,
})
export class SharePromptComponent {
  readonly share = input.required<MealShare>();
  /** Nombre de la comida en el registro de quien recibe */
  readonly mealName = input.required<string>();
  readonly busy = input(false);
  readonly answer = output<{ amount: number; unit: 'serving' | 'g' }>();
  readonly skip = output<void>();
  private readonly i18n = inject(I18n);

  protected readonly qty = signal('1');
  protected readonly grams = signal(false);

  protected readonly amount = computed(() => {
    const n = Number(this.qty().replace(',', '.'));
    return n > 0 && n <= 5000 ? n : 0;
  });

  protected readonly kcal = computed(() => {
    const r = this.share().recipe;
    const a = this.amount();
    if (!a) return null;
    return scaleNutrients(
      r,
      this.grams() && r.cookedG ? ((r.servings * a) / r.cookedG) * 100 : a * 100,
    ).kcal;
  });

  protected setGrams(on: boolean): void {
    const r = this.share().recipe;
    this.grams.set(on);
    this.qty.set(on && r.cookedG ? String(Math.round(r.cookedG / r.servings)) : '1');
  }
}
