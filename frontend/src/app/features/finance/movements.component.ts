import {
  Component,
  DestroyRef,
  ElementRef,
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
import { formatMoney } from '../lists/item-logic';
import { colorOf, iconOf } from '../lists/list-presets';
import { AdjustDialogComponent } from './adjust-dialog.component';
import { CashCountDialogComponent } from './cash-count-dialog.component';
import { cardPayment, type CardPayment } from './card-logic';
import { localToday } from './finance-logic';
import { TransferDialogComponent } from './transfer-dialog.component';
import { Account, Category, Movement, MovementColumn } from './finance.models';
import { FinanceStore } from './finance.store';
import { watchHeight } from '../../shared/watch-height';
import { MovementDialogComponent, MovementRequest } from './movement-dialog.component';
import {
  EMPTY_FILTERS,
  HIDEABLE_COLUMNS,
  MovementFilters,
  filterMovements,
  hasFilters,
  TRANSFERS_FILTER,
} from './movement-logic';

const PAGE = 150;

/**
 * Hoja de una cuenta: movimientos con saldo acumulado, búsqueda y filtros con su total,
 * columnas que cada persona oculta, agregar rápido, editar, borrar con deshacer y ajustar saldo.
 */
@Component({
  selector: 'oh-movements',
  imports: [
    TPipe,
    MovementDialogComponent,
    AdjustDialogComponent,
    TransferDialogComponent,
    CashCountDialogComponent,
  ],
  templateUrl: './movements.component.html',
  // El desplazamiento va aparte para que cada hoja de estilos quede bajo el límite de tamaño
  styleUrls: [
    './movements.component.scss',
    './movements-scroll.scss',
    './card-payment.scss',
    './movement-rate.scss',
  ],
  // Alto de la barra con los filtros (fija al desplazar): los títulos de las columnas van debajo
  host: { '[style.--mov-top-h.px]': 'topHeight()' },
})
export class MovementsComponent {
  readonly account = input.required<Account>();
  /** Cuentas activas del grupo: destinos posibles de una transferencia */
  readonly accounts = input<Account[]>([]);
  /** Algo cambió el saldo: la pantalla vuelve a pedir las cuentas */
  readonly changed = output<void>();

  private readonly store = inject(FinanceStore);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);

  protected readonly hideable = HIDEABLE_COLUMNS;
  protected readonly iconOf = iconOf;
  protected readonly colorOf = colorOf;
  protected readonly movements = signal<Movement[] | null>(null);
  /** Tarjeta con día de pago: cuándo toca pagar y cuánto falta */
  protected readonly payment = computed(() => {
    const credit = this.account().credit;
    const list = this.movements();
    return credit && list ? cardPayment(credit, list, localToday()) : null;
  });
  protected readonly categories = signal<Category[]>([]);
  protected readonly hidden = signal<Set<MovementColumn>>(new Set());
  protected readonly filters = signal<MovementFilters>(EMPTY_FILTERS);
  protected readonly newestFirst = signal(true);
  protected readonly limit = signal(PAGE);
  protected readonly error = signal<string | null>(null);
  protected readonly request = signal<MovementRequest | null>(null);
  /** Celular: los filtros quedaron arriba, fuera de la vista (aparece el botón 🔍) */
  protected readonly filtersAway = signal(false);
  /** Celular: búsqueda y filtros fijos arriba sin volver al inicio */
  protected readonly pinned = signal(false);
  private readonly filtersEl = viewChild<ElementRef<HTMLElement>>('filtersEl');
  private readonly topEl = viewChild<ElementRef<HTMLElement>>('topEl');
  private readonly tableWrap = viewChild<ElementRef<HTMLElement>>('tableWrap');
  /**
   * La tabla no cabe en la hoja (montos largos, como "-COP 5,090,839", en un computador angosto):
   * se desplaza de lado dentro de la hoja en vez de salirse de los márgenes.
   */
  protected readonly wide = signal(false);
  protected readonly topHeight = signal(0);

  protected readonly filtered = computed(() =>
    filterMovements(this.movements() ?? [], this.filters()),
  );
  protected readonly filtering = computed(() => hasFilters(this.filters()));
  protected readonly rows = computed(() => {
    const rows = this.filtered().rows;
    return (this.newestFirst() ? [...rows].reverse() : rows).slice(0, this.limit());
  });
  protected readonly more = computed(() => this.filtered().rows.length - this.rows().length);
  protected readonly show = (c: MovementColumn) => !this.hidden().has(c);
  protected readonly canEdit = computed(() => this.account().permissions.canEdit);
  /** Hay otra cuenta que la persona puede editar: se puede transferir */
  protected readonly canTransfer = computed(
    () =>
      this.canEdit() &&
      this.accounts().some((a) => a.id !== this.account().id && a.permissions.canEdit),
  );
  protected readonly transfersFilter = TRANSFERS_FILTER;
  private loadedFamily: string | null = null;

  /** Solo al cambiar de cuenta (no cuando llega la misma cuenta con el saldo nuevo) */
  private readonly accountId = computed(() => this.account().id);

  constructor() {
    watchHeight(this.topEl, this.topHeight);
    // Celular: saber si los filtros se ven, para ofrecer el botón que los trae
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(([entry]) => {
        if (!this.pinned())
          this.filtersAway.set(!entry!.isIntersecting && entry!.boundingClientRect.top < 0);
      });
      effect(() => {
        const el = this.filtersEl()?.nativeElement;
        observer.disconnect();
        if (el) observer.observe(el);
      });
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
    if (typeof ResizeObserver !== 'undefined') {
      const check = () => {
        const wrap = this.tableWrap()?.nativeElement;
        const table = wrap?.querySelector('table');
        if (wrap && table) this.wide.set(table.scrollWidth > wrap.clientWidth + 1);
      };
      const resize = new ResizeObserver(check);
      effect(() => {
        const wrap = this.tableWrap()?.nativeElement;
        resize.disconnect();
        if (!wrap) return;
        resize.observe(wrap);
        const table = wrap.querySelector('table');
        if (table) resize.observe(table);
      });
      // Las filas cambian el ancho de la tabla
      effect(() => {
        this.movements();
        untracked(() => requestAnimationFrame(check));
      });
      inject(DestroyRef).onDestroy(() => resize.disconnect());
    }
    // Al terminar de enviar los cambios hechos sin conexión, se trae la versión del servidor (con números)
    effect(() => {
      if (this.store.synced() > 0) untracked(() => void this.load(this.account()));
    });
    effect(() => {
      this.accountId();
      untracked(() => {
        const a = this.account();
        this.filters.set(EMPTY_FILTERS);
        this.limit.set(PAGE);
        void this.load(a);
        if (this.loadedFamily !== a.familyId) {
          this.loadedFamily = a.familyId;
          void this.store
            .categories(a.familyId)
            .then((c) => this.categories.set(c.categories))
            .catch(() => this.categories.set([]));
        }
      });
    });
  }

  private async load(a: Account): Promise<void> {
    try {
      const data = await this.store.movements(a.id, a.permissions.supervision);
      if (this.account().id !== a.id) return; // cambió de pestaña mientras tanto
      this.movements.set(data.movements);
      this.hidden.set(new Set(data.hiddenColumns));
      this.error.set(null);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  /** Botón 🔍 (celular): fija la búsqueda y los filtros arriba, o los suelta */
  protected togglePinned(): void {
    const pinned = !this.pinned();
    this.pinned.set(pinned);
    if (!pinned) this.filtersAway.set(true);
  }

  protected async refresh(): Promise<void> {
    await this.load(this.account());
    this.changed.emit();
  }

  // ---------- Formato ----------

  /** Descripción del ajuste que viene de Contar efectivo si no se escribe otra */
  protected cashFallback(): string {
    return this.i18n.t('finance.cash.adjustDescription');
  }

  protected money(n: number): string {
    return formatMoney(n, this.account().currency, this.i18n.locale());
  }

  /** Cuenta en otra moneda: cada monto muestra su equivalente en la del grupo */
  protected readonly foreign = computed(
    () => this.account().currency !== this.account().groupCurrency,
  );

  protected groupMoney(n: number): string {
    return formatMoney(n, this.account().groupCurrency, this.i18n.locale());
  }

  protected rateTitle(m: Movement): string {
    if (m.rateStatus === 'pending' || m.groupAmount == null) return this.i18n.t('finance.currency.unconfirmed');
    return `1 ${this.account().currency} = ${m.rate} ${this.account().groupCurrency}`;
  }

  protected paymentWhen(p: CardPayment): string {
    if (p.daysLeft === 0) return this.i18n.t('finance.credit.dueToday');
    if (p.daysLeft === 1) return this.i18n.t('finance.credit.dueTomorrow');
    return this.i18n.t('finance.credit.dueIn', { n: p.daysLeft });
  }

  /** "350 por pagar", "Al día ✓" o, antes del corte, "El corte es el 28 nov" */
  protected paymentState(p: CardPayment): string {
    const c = p.cycle;
    if (c.pending > 0) return this.i18n.t('finance.credit.pending', { amount: this.money(c.pending) });
    if (!c.closed && c.cut) return this.i18n.t('finance.credit.cutComing', { date: this.date(c.cut) });
    return this.i18n.t('finance.credit.upToDate');
  }

  protected date(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y!, m! - 1, d!).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  /** "→ Visa · V0002" o "← Nu"; si la otra cuenta no se ve, "otra cuenta" */
  protected transferLabel(m: Movement): string {
    const t = m.transfer!;
    const name = t.accountName ?? this.i18n.t('finance.transfers.otherAccount');
    const arrow = m.kind === 'transfer_out' ? '→' : '←';
    return t.code ? `${arrow} ${name} · ${t.code}` : `${arrow} ${name}`;
  }

  protected columnLabel(c: MovementColumn): string {
    return this.i18n.t(`finance.movements.columns.${c}` as TranslationKey);
  }

  // ---------- Filtros y columnas ----------

  protected setFilter(changes: Partial<MovementFilters>): void {
    this.filters.update((f) => ({ ...f, ...changes }));
    this.limit.set(PAGE);
  }

  protected clearFilters(): void {
    this.filters.set(EMPTY_FILTERS);
  }

  async toggleColumn(c: MovementColumn): Promise<void> {
    const next = new Set(this.hidden());
    if (next.has(c)) next.delete(c);
    else next.add(c);
    this.hidden.set(next);
    await this.store.setHiddenColumns(this.account().id, [...next]).catch(() => undefined);
  }

  // ---------- Agregar, editar, borrar ----------

  openNew(): void {
    this.request.set({ movement: null });
  }

  protected open(m: Movement): void {
    this.request.set({ movement: m });
  }

  protected async onSaved(): Promise<void> {
    await this.refresh();
  }

  protected async onDelete(m: Movement): Promise<void> {
    try {
      await this.store.deleteMovement(this.account(), m);
      await this.refresh();
      this.toast.show(this.i18n.t('finance.movements.deleted', { code: m.code || m.description }), {
        actionLabel: this.i18n.t('finance.movements.undo'),
        action: () => void this.undo(m),
      });
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  private async undo(m: Movement): Promise<void> {
    try {
      await this.store.restoreMovement(this.account(), m);
      await this.refresh();
      this.toast.show(this.i18n.t('finance.movements.restored', { code: m.code || m.description }));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }
}
