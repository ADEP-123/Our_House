import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toApiError } from '../../core/api/api-error';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ToastService } from '../../shared/toast.service';
import { localToday } from '../finance/finance-logic';
import { amountForInput, parseAmount } from '../finance/movement-logic';
import { RatesService } from '../finance/rates.service';
import { formatMoney } from './item-logic';
import { iconOf } from './list-presets';
import { paymentSums } from './payment-logic';
import { ListPaymentsData, ListPaymentsService } from './list-payments.service';

const NONE = '__none__';
const EXTRA_SUGGESTIONS = ['taxes', 'bags', 'tip', 'delivery', 'other'] as const;
type ExtraSuggestion = (typeof EXTRA_SUGGESTIONS)[number];

interface Extra {
  key: number;
  label: string;
  amount: string;
}

/**
 * Registrar pago: se marcan los artículos pagados (de esta lista y, si se quiere, de otras listas de compras),
 * se agregan adicionales (impuestos, bolsas…) y se puede escribir el total real del recibo.
 * Todo queda en un solo gasto en finanzas; la diferencia con lo sumado no se reparte entre los artículos.
 */
@Component({
  selector: 'oh-payment-dialog',
  imports: [TPipe],
  template: `
    <dialog #dialog aria-labelledby="payment-title" (close)="closed.emit()">
      <form (submit)="$event.preventDefault(); save()" novalidate>
        <h2 id="payment-title">{{ 'lists.payment.title' | t }}</h2>
        <p class="oh-muted">{{ 'lists.payment.pickIntro' | t }}</p>

        @for (src of sources(); track src.listId) {
          <section class="src">
            @if (sources().length > 1) {
              <h3>{{ src.listName }}</h3>
            }
            @if (src.items.length) {
              <p class="group">{{ 'lists.payment.withPrice' | t }}</p>
              <ul class="items">
                @for (i of src.items; track i.id) {
                  <li>
                    <label class="pick">
                      <input type="checkbox" [checked]="isChosen(i.id)" (change)="toggle(i.id)" />
                      <span class="text">{{ i.text }}</span>
                    </label>
                    <span class="amount">{{ money(i.amount) }}</span>
                  </li>
                }
              </ul>
            }
            @if (src.unpriced.length) {
              <p class="group">{{ 'lists.payment.unpriced' | t }}</p>
              <ul class="items">
                @for (i of src.unpriced; track i.id) {
                  <li>
                    <label class="pick">
                      <input type="checkbox" [checked]="isChosen(i.id)" (change)="toggle(i.id)" />
                      <span class="text">{{ i.text }}</span>
                    </label>
                    @if (isChosen(i.id)) {
                      <input
                        class="oh-input price"
                        inputmode="decimal"
                        autocomplete="off"
                        [attr.aria-label]="('lists.payment.price' | t) + ': ' + i.text"
                        [placeholder]="'lists.payment.price' | t"
                        [value]="priceOf(i.id)"
                        (input)="setPrice(i.id, $any($event.target).value)"
                      />
                    }
                  </li>
                }
              </ul>
            }
            @if (src.toBuy.length) {
              <button
                type="button"
                class="group toggle"
                [attr.aria-expanded]="openToBuy().has(src.listId)"
                (click)="toggleToBuy(src.listId)"
              >
                {{ openToBuy().has(src.listId) ? '▾' : '▸' }}
                {{ 'lists.payment.toBuy' | t: { n: src.toBuy.length } }}
              </button>
              @if (openToBuy().has(src.listId)) {
                <p class="oh-hint">{{ 'lists.payment.toBuyHint' | t }}</p>
                <ul class="items">
                  @for (i of src.toBuy; track i.id) {
                    <li>
                      <label class="pick">
                        <input type="checkbox" [checked]="isChosen(i.id)" (change)="toggle(i.id)" />
                        <span class="text">{{ i.text }}</span>
                      </label>
                      @if (isChosen(i.id)) {
                        <input
                          class="oh-input price"
                          inputmode="decimal"
                          autocomplete="off"
                          [attr.aria-label]="('lists.payment.price' | t) + ': ' + i.text"
                          [placeholder]="'lists.payment.price' | t"
                          [value]="priceOf(i.id)"
                          (input)="setPrice(i.id, $any($event.target).value)"
                        />
                      }
                    </li>
                  }
                </ul>
              }
            }
          </section>
        }

        @if (otherLists().length) {
          <div class="oh-field">
            <label for="payment-other">{{ 'lists.payment.otherList' | t }}</label>
            <select
              id="payment-other"
              class="oh-input"
              (change)="addList($any($event.target))"
              [disabled]="loadingList()"
            >
              <option value="" selected>{{ 'lists.payment.otherListChoose' | t }}</option>
              @for (l of otherLists(); track l.id) {
                <option [value]="l.id">{{ iconOf(l.icon) }} {{ l.name }}</option>
              }
            </select>
          </div>
        }

        <fieldset class="extras">
          <legend>{{ 'lists.payment.extras' | t }}</legend>
          @for (e of extras(); track e.key; let i = $index) {
            <div class="extra">
              <input
                class="oh-input"
                maxlength="40"
                [attr.aria-label]="'lists.payment.extraLabel' | t"
                [placeholder]="'lists.payment.extraLabel' | t"
                [value]="e.label"
                [id]="'extra-label-' + e.key"
                (input)="setExtra(i, { label: $any($event.target).value })"
              />
              <input
                class="oh-input money"
                inputmode="decimal"
                autocomplete="off"
                [attr.aria-label]="'lists.payment.extraAmount' | t"
                [placeholder]="'lists.payment.extraAmount' | t"
                [value]="e.amount"
                [id]="'extra-amount-' + e.key"
                (input)="setExtra(i, { amount: $any($event.target).value })"
              />
              <button
                type="button"
                class="oh-btn oh-btn--text"
                [attr.aria-label]="'lists.payment.removeExtra' | t"
                (click)="removeExtra(i)"
              >
                ✕
              </button>
            </div>
          }
          <div class="chips">
            @for (s of suggestions; track s) {
              <button type="button" class="chip" (click)="addExtra(s)">
                + {{ suggestionLabel(s) }}
              </button>
            }
          </div>
        </fieldset>

        <div class="totals">
          <p>
            {{ 'lists.payment.itemsSum' | t: { amount: money(itemsSum()) } }}
            @if (extrasSum()) {
              · {{ 'lists.payment.extrasSum' | t: { amount: money(extrasSum()) } }}
            }
          </p>
          <div class="oh-field">
            <label for="payment-total">{{ 'lists.payment.totalPaid' | t }}</label>
            <input
              id="payment-total"
              class="oh-input"
              inputmode="decimal"
              autocomplete="off"
              [placeholder]="money(sum())"
              [value]="totalText()"
              (input)="totalText.set($any($event.target).value)"
            />
            <p class="oh-hint">{{ 'lists.payment.totalHint' | t }}</p>
          </div>
          @if (difference()) {
            <p class="difference">
              {{ 'lists.payment.difference' | t: { amount: signed(difference()) } }}
            </p>
          }
        </div>

        <div class="oh-field">
          <label for="payment-account">{{ 'lists.payment.account' | t }}</label>
          <select
            id="payment-account"
            class="oh-input"
            (change)="account.set($any($event.target).value)"
          >
            @for (a of data().accounts; track a.id) {
              <option [value]="a.id" [selected]="account() === a.id">
                {{ a.name }}{{ a.currency && a.currency !== data().currency ? ' · ' + a.currency : '' }}
              </option>
            }
            <option [value]="none" [selected]="account() === none">
              {{ 'lists.payment.noRegister' | t }}
            </option>
          </select>
          @if (!data().accounts.length) {
            <p class="oh-hint">{{ 'lists.payment.noAccounts' | t }}</p>
          }
        </div>

        @if (account() !== none) {
          <div class="row">
            <div class="oh-field">
              <label for="payment-category">{{ 'lists.payment.category' | t }}</label>
              <select
                id="payment-category"
                class="oh-input"
                (change)="category.set($any($event.target).value)"
              >
                @if (!category()) {
                  <option value="" selected>{{ 'lists.payment.chooseCategory' | t }}</option>
                }
                @for (c of data().categories; track c.id) {
                  <option [value]="c.id" [selected]="category() === c.id">
                    {{ iconOf(c.icon) }} {{ c.name }}
                  </option>
                }
              </select>
            </div>
            <div class="oh-field">
              <label for="payment-date">{{ 'lists.payment.date' | t }}</label>
              <input
                id="payment-date"
                class="oh-input"
                type="date"
                [value]="date()"
                (input)="date.set($any($event.target).value)"
              />
            </div>
          </div>
          <!-- Cuenta en otra moneda: lo que salió de la cuenta (sugerido con la tasa del día) -->
          @if (foreign(); as cur) {
            <div class="oh-field">
              <label for="payment-account-amount">{{
                'finance.currency.fromAccount' | t: { currency: cur }
              }}</label>
              <input
                id="payment-account-amount"
                class="oh-input"
                inputmode="decimal"
                autocomplete="off"
                [value]="accountAmount()"
                (input)="onAccountAmount($any($event.target).value)"
              />
              <p class="oh-hint">
                {{ 'finance.currency.fromAccountHint' | t: { currency: data().currency } }}
              </p>
            </div>
          }
        }

        @if (error(); as err) {
          <p class="oh-alert is-error" role="alert">{{ err }}</p>
        } @else if (!chosenCount() && !extras().length) {
          <p class="oh-hint">{{ 'lists.payment.nothingChosen' | t }}</p>
        }
        <div class="actions">
          <button type="button" class="oh-btn oh-btn--text" (click)="close()">
            {{ 'lists.items.cancel' | t }}
          </button>
          <button type="submit" class="oh-btn oh-btn--filled" [disabled]="!valid()">
            {{
              (account() === none
                ? 'lists.payment.confirmNoRegister'
                : 'lists.payment.confirmAmount'
              ) | t: { amount: money(total() ?? 0) }
            }}
          </button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(94vw, 520px);
      max-height: 92dvh;
      padding: 22px;
      border: 0;
      border-radius: var(--oh-radius-lg);
      background: var(--oh-surface);
      color: var(--oh-text);
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }
    form {
      display: grid;
      gap: 14px;
    }
    h2 {
      font-size: 1.125rem;
      margin: 0;
    }
    h3 {
      margin: 0 0 4px;
      font-size: 0.9375rem;
    }
    p {
      margin: 0;
    }
    .src {
      display: grid;
      gap: 6px;
    }
    .group {
      margin-top: 4px;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--oh-text-muted);
    }
    .toggle {
      justify-self: start;
      padding: 4px 0;
      border: 0;
      background: none;
      font: inherit;
      cursor: pointer;
    }
    .items {
      display: grid;
      gap: 2px;
      margin: 0;
      padding: 6px 10px;
      list-style: none;
      border-radius: 12px;
      background: color-mix(in srgb, var(--oh-text) 5%, var(--oh-surface));
    }
    .items li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-height: 40px;
      font-variant-numeric: tabular-nums;
    }
    .pick {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
      cursor: pointer;
    }
    .pick input {
      flex: none;
      width: 20px;
      height: 20px;
      accent-color: var(--oh-primary);
    }
    .text {
      overflow-wrap: anywhere;
    }
    .price {
      width: 110px;
      min-height: 36px;
    }
    .extras {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-bottom: 6px;
      font-weight: 600;
    }
    .extra {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 110px auto;
      gap: 6px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      min-height: 32px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px dashed var(--oh-border-strong);
      background: transparent;
      color: var(--oh-text);
      font: inherit;
      font-size: 0.8125rem;
      cursor: pointer;
    }
    .totals {
      display: grid;
      gap: 8px;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--oh-border);
    }
    .difference {
      font-weight: 600;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 12px;
    }
    @media (max-width: 420px) {
      .row {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class PaymentDialogComponent implements OnInit {
  /** Lo pendiente de la lista abierta */
  readonly data = input.required<ListPaymentsData>();
  readonly closed = output<void>();
  /** Se registró: la lista vuelve a cargarse (pudo marcar artículos como comprados) */
  readonly paid = output<void>();

  private readonly payments = inject(ListPaymentsService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly rates = inject(RatesService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly none = NONE;
  protected readonly iconOf = iconOf;
  protected readonly suggestions = EXTRA_SUGGESTIONS;

  /** La lista abierta y las que se agregaron */
  protected readonly sources = signal<ListPaymentsData[]>([]);
  /** Elegidos: id → precio escrito (solo para los que no tienen precio) */
  private readonly chosen = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly openToBuy = signal<ReadonlySet<string>>(new Set());
  protected readonly extras = signal<Extra[]>([]);
  protected readonly totalText = signal('');
  protected readonly account = signal(NONE);
  protected readonly category = signal('');
  protected readonly date = signal(localToday());
  protected readonly busy = signal(false);
  protected readonly loadingList = signal(false);
  protected readonly error = signal<string | null>(null);
  private paymentId = crypto.randomUUID();
  private nextKey = 0;

  protected readonly otherLists = computed(() => {
    const added = new Set(this.sources().map((s) => s.listId));
    return this.data().otherLists.filter((l) => !added.has(l.id));
  });
  private readonly priced = computed(
    () => new Map(this.sources().flatMap((s) => s.items.map((i) => [i.id, i.amount] as const))),
  );
  protected readonly chosenCount = computed(() => this.chosen().size);
  private readonly parse = (text: string) => parseAmount(text, this.i18n.locale());
  private readonly sums = computed(() =>
    paymentSums(this.chosen(), this.priced(), this.extras(), this.totalText(), this.parse),
  );
  protected readonly itemsSum = computed(() => this.sums().itemsSum);
  protected readonly extrasSum = computed(() => this.sums().extrasSum);
  protected readonly sum = computed(() => this.sums().sum);
  /** El total escrito o, si no se escribió, la suma */
  protected readonly total = computed(() => this.sums().total);
  protected readonly difference = computed(() => this.sums().difference);

  /** Moneda por cuenta: moneda de la cuenta elegida si es otra que la del grupo */
  protected readonly foreign = computed(() => {
    const a = this.data().accounts.find((x) => x.id === this.account());
    return a?.currency && a.currency !== this.data().currency ? a.currency : null;
  });
  protected readonly accountAmount = signal('');
  private accountAmountTouched = false;
  private readonly dayRate = signal<number | null>(null);
  private readonly accountValue = computed(() => this.parse(this.accountAmount()));

  protected readonly valid = computed(() => {
    if (this.foreign() && !((this.accountValue() ?? 0) > 0)) return false;
    const total = this.total();
    const extrasOk = this.extras().every(
      (e) => e.label.trim() && (this.parse(e.amount) ?? 0) !== 0,
    );
    const pricesOk = [...this.chosen().values()].every(
      (p) => !p.trim() || (this.parse(p) ?? -1) >= 0,
    );
    return (
      !this.busy() &&
      (this.chosenCount() > 0 || this.extras().length > 0) &&
      total !== null &&
      (this.account() === NONE ? total >= 0 : total > 0) &&
      extrasOk &&
      pricesOk &&
      (this.account() === NONE || (!!this.category() && /^\d{4}-\d{2}-\d{2}$/.test(this.date())))
    );
  });

  constructor() {
    // Tasa del día de la cuenta en otra moneda; lo que sale se sugiere con ella hasta que se escriba
    effect(() => {
      const cur = this.foreign();
      const date = this.date();
      if (!cur) return;
      untracked(() => {
        this.dayRate.set(null);
        void this.rates.rate(cur, this.data().currency, date).then((r) => {
          if (this.foreign() === cur) this.dayRate.set(r?.rate ?? null);
        });
      });
    });
    effect(() => {
      const total = this.total();
      const rate = this.dayRate();
      if (!this.foreign() || !rate || total === null) return;
      untracked(() => {
        if (!this.accountAmountTouched)
          this.accountAmount.set(amountForInput(Math.max(0.01, total / rate), this.i18n.locale()));
      });
    });
  }

  protected onAccountAmount(value: string): void {
    this.accountAmountTouched = true;
    this.accountAmount.set(value);
  }

  ngOnInit(): void {
    const d = this.data();
    this.sources.set([d]);
    this.account.set(d.accountId ?? d.accounts[0]?.id ?? NONE);
    this.category.set(
      d.categoryId && d.categories.some((c) => c.id === d.categoryId) ? d.categoryId : '',
    );
    // Sin nada comprado, se abren directo los que faltan por comprar
    if (!d.items.length && !d.unpriced.length) this.openToBuy.set(new Set([d.listId]));
    this.dialog().nativeElement.showModal();
  }

  protected money(value: number): string {
    return formatMoney(value, this.data().currency, this.i18n.locale());
  }

  protected signed(value: number): string {
    return (value > 0 ? '+' : '') + this.money(value);
  }

  protected suggestionLabel(s: ExtraSuggestion): string {
    return this.i18n.t(`lists.payment.extraSuggest.${s}` as TranslationKey);
  }

  protected isChosen(id: string): boolean {
    return this.chosen().has(id);
  }

  protected priceOf(id: string): string {
    return this.chosen().get(id) ?? '';
  }

  protected toggle(id: string): void {
    this.chosen.update((m) => {
      const next = new Map(m);
      if (next.has(id)) next.delete(id);
      else next.set(id, '');
      return next;
    });
  }

  protected setPrice(id: string, value: string): void {
    this.chosen.update((m) => new Map(m).set(id, value));
  }

  protected toggleToBuy(listId: string): void {
    this.openToBuy.update((s) => {
      const next = new Set(s);
      if (next.has(listId)) next.delete(listId);
      else next.add(listId);
      return next;
    });
  }

  /** Agregar artículos de otra lista de compras al mismo pago */
  protected async addList(select: HTMLSelectElement): Promise<void> {
    const id = select.value;
    select.value = '';
    if (!id) return;
    this.loadingList.set(true);
    try {
      const data = await this.payments.fetch(id);
      this.sources.update((s) => [...s, data]);
      if (!data.items.length && !data.unpriced.length)
        this.openToBuy.update((s) => new Set(s).add(data.listId));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loadingList.set(false);
    }
  }

  protected addExtra(s: ExtraSuggestion): void {
    const key = this.nextKey++;
    this.extras.update((e) => [
      ...e,
      { key, label: s === 'other' ? '' : this.suggestionLabel(s), amount: '' },
    ]);
    setTimeout(() =>
      (
        this.dialog().nativeElement.querySelector(
          `#extra-${s === 'other' ? 'label' : 'amount'}-${key}`,
        ) as HTMLInputElement | null
      )?.focus(),
    );
  }

  protected setExtra(index: number, change: Partial<Extra>): void {
    this.extras.update((e) => e.map((x, i) => (i === index ? { ...x, ...change } : x)));
  }

  protected removeExtra(index: number): void {
    this.extras.update((e) => e.filter((_, i) => i !== index));
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  async save(): Promise<void> {
    if (!this.valid()) return;
    const accountId = this.account() === NONE ? null : this.account();
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await this.payments.register({
        id: this.paymentId,
        accountId,
        ...(accountId ? { categoryId: this.category(), date: this.date() } : {}),
        items: [...this.chosen()].map(([id, price]) => ({
          id,
          price: this.priced().has(id) || !price.trim() ? null : this.parse(price),
        })),
        extras: this.extras().map((e) => ({
          label: e.label.trim(),
          amount: this.parse(e.amount)!,
        })),
        total: this.totalText().trim() ? this.total() : null,
        ...(accountId && this.foreign() ? { accountAmount: this.accountValue() } : {}),
      });
      this.paid.emit();
      this.close();
      const name = this.data().accounts.find((a) => a.id === accountId)?.name ?? '';
      this.toast.show(
        accountId
          ? this.i18n.t('lists.payment.done', {
              amount: this.money(result.amount),
              account: name,
              code: result.movementCode ?? '',
            })
          : this.i18n.t('lists.payment.doneNoRegister', { amount: this.money(result.amount) }),
      );
    } catch (err) {
      // Mismo id al reintentar: si el pago sí llegó, no se registra dos veces
      this.error.set(this.i18n.error(toApiError(err).code));
      void this.payments.refresh();
    } finally {
      this.busy.set(false);
    }
  }
}
