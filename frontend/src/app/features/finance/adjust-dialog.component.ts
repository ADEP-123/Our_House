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
import { toApiError } from '../../core/api/api-error';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { openModal } from '../../shared/modal';
import { formatMoney } from '../lists/item-logic';
import { AmountInputDirective } from './amount-input.directive';
import { localToday } from './finance-logic';
import { Account, Category } from './finance.models';
import { FinanceStore } from './finance.store';
import { amountForInput, parseAmount } from './movement-logic';

/** Botones rápidos de "¿En qué se fue?" */
const QUICK: TranslationKey[] = [
  'finance.movements.adjustQuickMisc',
  'finance.movements.adjustQuickFees',
  'finance.movements.adjustQuickInterest',
  'finance.movements.adjustQuickRounding',
];

/**
 * Ajustar saldo: se escribe el saldo real y se crea un movimiento por la diferencia, con una
 * descripción ("¿En qué se fue?") y, si se elige, una categoría: entonces la diferencia queda como
 * gasto o ingreso de esa categoría en lugar de "ajuste". También lo abre Contar efectivo con el total.
 */
@Component({
  selector: 'oh-adjust-dialog',
  imports: [TPipe, AmountInputDirective],
  template: `
    <dialog #dialog aria-labelledby="adjust-title">
      <form (submit)="$event.preventDefault(); save()" novalidate>
        <h2 id="adjust-title">{{ 'finance.movements.adjustTitle' | t }}</h2>
        <p class="oh-hint">
          {{ 'finance.movements.adjustHint' | t: { balance: money(account().balance) } }}
        </p>
        <div class="row">
          <div class="oh-field">
            <label for="adjust-real">{{ 'finance.movements.adjustReal' | t }}</label>
            <input
              #realInput
              id="adjust-real"
              class="oh-input big"
              ohAmount
              inputmode="decimal"
              autocomplete="off"
              [value]="text()"
              (input)="text.set($any($event.target).value)"
            />
          </div>
          <div class="oh-field">
            <label for="adjust-date">{{ 'finance.movements.date' | t }}</label>
            <input
              id="adjust-date"
              class="oh-input"
              type="date"
              [value]="date()"
              (input)="date.set($any($event.target).value)"
            />
          </div>
        </div>

        <div class="oh-field">
          <label for="adjust-what">{{ 'finance.movements.adjustWhat' | t }}</label>
          <input
            id="adjust-what"
            class="oh-input"
            maxlength="200"
            autocomplete="off"
            [placeholder]="fallback()"
            [value]="description()"
            (input)="description.set($any($event.target).value)"
          />
          <div class="quick">
            @for (q of quick; track q) {
              <button
                type="button"
                class="chip"
                [attr.aria-pressed]="description() === (q | t)"
                (click)="pick(q)"
              >
                {{ q | t }}
              </button>
            }
          </div>
        </div>

        <div class="oh-field">
          <label for="adjust-category">{{ 'finance.movements.adjustCategory' | t }}</label>
          <select
            id="adjust-category"
            class="oh-input"
            aria-describedby="adjust-category-hint"
            [value]="categoryId()"
            (change)="categoryId.set($any($event.target).value)"
          >
            <option value="">{{ 'finance.movements.adjustNoCategory' | t }}</option>
            @for (c of usable(); track c.id) {
              <option [value]="c.id">{{ c.name }}</option>
            }
          </select>
          <p id="adjust-category-hint" class="oh-hint">
            {{ 'finance.movements.adjustCategoryHint' | t }}
          </p>
        </div>

        @if (diff(); as d) {
          <p class="diff" [class.negative]="d < 0">
            @if (category(); as c) {
              {{
                (d < 0 ? 'finance.movements.adjustAsExpense' : 'finance.movements.adjustAsIncome')
                  | t: { amount: money(d < 0 ? -d : d), category: c.name }
              }}
            } @else {
              {{ 'finance.movements.adjustDiff' | t: { amount: (d > 0 ? '+' : '') + money(d) } }}
            }
          </p>
        }
        @if (error(); as e) {
          <p class="oh-alert is-error" role="alert">{{ e }}</p>
        }
        <div class="actions">
          <button type="button" class="oh-btn oh-btn--text" (click)="close()">
            {{ 'finance.cancel' | t }}
          </button>
          <button type="submit" class="oh-btn oh-btn--filled" [disabled]="busy() || !diff()">
            {{ 'finance.movements.adjustSave' | t }}
          </button>
        </div>
      </form>
    </dialog>
  `,
  styleUrl: './adjust-dialog.scss',
})
export class AdjustDialogComponent {
  readonly account = input.required<Account>();
  /** Categorías del grupo (se ofrecen las habilitadas) */
  readonly categories = input<Category[]>([]);
  readonly saved = output<void>();

  private readonly store = inject(FinanceStore);
  private readonly i18n = inject(I18n);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('realInput');

  protected readonly quick = QUICK;
  protected readonly text = signal('');
  protected readonly date = signal(localToday());
  protected readonly description = signal('');
  /** Descripción si no se escribe nada: "Ajuste de saldo" o, desde Contar efectivo, "Conteo de efectivo" */
  protected readonly fallback = signal('');
  protected readonly categoryId = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly usable = computed(() => this.categories().filter((c) => !c.disabled));
  protected readonly category = computed(
    () => this.usable().find((c) => c.id === this.categoryId()) ?? null,
  );
  protected readonly diff = computed(() => {
    const real = parseAmount(this.text(), this.i18n.locale());
    return real === null ? null : Math.round((real - this.account().balance) * 100) / 100;
  });

  /** prefill: el saldo real ya escrito (Contar efectivo) y la descripción por defecto */
  open(prefill?: { balance: number; fallback: string }): void {
    const balance = prefill?.balance ?? this.account().balance;
    this.text.set(amountForInput(balance, this.i18n.locale()));
    this.date.set(localToday());
    this.description.set('');
    this.fallback.set(prefill?.fallback ?? this.i18n.t('finance.movements.adjustDescription'));
    this.categoryId.set('');
    this.error.set(null);
    openModal(this.dialog().nativeElement);
    // El saldo queda seleccionado de inmediato: lo que se escriba lo reemplaza,
    // aunque se empiece a escribir antes de que la pantalla se actualice
    const input = this.input()?.nativeElement;
    if (input) {
      input.value = this.text();
      input.focus();
      input.select();
    }
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected pick(key: TranslationKey): void {
    this.description.set(this.i18n.t(key));
  }

  protected money(n: number): string {
    return formatMoney(n, this.account().currency, this.i18n.locale());
  }

  async save(): Promise<void> {
    const real = parseAmount(this.text(), this.i18n.locale());
    if (real === null || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.store.adjust(this.account(), {
        id: crypto.randomUUID(),
        balance: real,
        date: this.date(),
        description: this.description().trim() || this.fallback(),
        category: this.category(),
      });
      this.close();
      this.saved.emit();
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}
