import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { SyncStatus } from '../../core/offline/sync-status.service';
import { formatMoney } from './item-logic';
import { ListPaymentSummary, ListPaymentsData, ListPaymentsService } from './list-payments.service';
import { ListDetail } from './lists.models';
import { PaymentDialogComponent } from './payment-dialog.component';

/**
 * Barra de "Registrar pago" en una lista de compras: lo pagado (o comprado sin precio) desde el último pago,
 * el botón que abre la ventana para elegir qué se pagó y el último pago hecho. Solo en la lista abierta.
 */
@Component({
  selector: 'oh-list-payment',
  imports: [TPipe, PaymentDialogComponent],
  template: `
    @if (data(); as d) {
      @if (showBar()) {
        <div class="pay">
          @if (d.total > 0) {
            <span class="due"
              >🧾 {{ 'lists.payment.pending' | t: { amount: money(d.total) } }}</span
            >
          } @else if (d.unpriced.length) {
            <span class="due"
              >🧾 {{ 'lists.payment.unpricedPending' | t: { n: d.unpriced.length } }}</span
            >
          }
          @if (canOpen()) {
            <button
              type="button"
              class="oh-btn oh-btn--tonal"
              [disabled]="!sync.online()"
              (click)="open()"
            >
              {{ 'lists.payment.register' | t }}
            </button>
          }
          @if (d.recent[0]; as p) {
            <span class="oh-hint last">{{ lastLabel(p) }}</span>
          }
        </div>
        @if (canOpen() && !sync.online()) {
          <p class="oh-hint">{{ 'lists.payment.offline' | t }}</p>
        }
      }
    }
    @if (dialogData(); as d) {
      <oh-payment-dialog [data]="d" (paid)="paid.emit()" (closed)="dialogData.set(null)" />
    }
  `,
  styles: `
    .pay {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      margin-top: 8px;
    }
    .due {
      font-weight: 600;
    }
    .last {
      flex-basis: 100%;
    }
  `,
})
export class ListPaymentComponent {
  readonly list = input.required<ListDetail>();
  /** Se registró un pago: la lista se vuelve a cargar */
  readonly paid = output<void>();

  private readonly payments = inject(ListPaymentsService);
  private readonly i18n = inject(I18n);
  protected readonly sync = inject(SyncStatus);

  protected readonly data = this.payments.data;
  /** Ventana abierta con lo pendiente al momento de abrirla */
  protected readonly dialogData = signal<ListPaymentsData | null>(null);

  private readonly somethingBought = computed(() => {
    const d = this.data();
    return !!d && (d.total > 0 || d.unpriced.length > 0);
  });
  /** Se puede registrar lo comprado o, si no hay nada comprado, pagar lo que falta por comprar */
  protected readonly canOpen = computed(() => {
    const d = this.data();
    return !!d?.canRegister && (this.somethingBought() || d.toBuy.length > 0);
  });
  protected readonly showBar = computed(
    () => this.somethingBought() || !!this.data()?.recent.length || this.canOpen(),
  );

  constructor() {
    // Se trae de nuevo cuando cambia lo pagado en la lista (propio o de otra persona)
    const key = computed(() => {
      const l = this.list();
      return l.features.includes('purchases') && !l.permissions.supervision
        ? `${l.id}|${l.spent}|${l.updatedAt}|${l.counts.completed}`
        : null;
    });
    effect(() => {
      const k = key();
      const listId = this.list().id;
      untracked(() => {
        // Siempre se cambia a esta lista: así no queda la barra de la lista de compras anterior
        this.payments.open(listId);
        if (k) void this.payments.refresh();
      });
    });
  }

  protected money(value: number): string {
    return formatMoney(value, this.data()?.currency ?? this.list().currency, this.i18n.locale());
  }

  protected lastLabel(p: ListPaymentSummary): string {
    const where = !p.registered
      ? this.i18n.t('lists.payment.lastNotRegistered')
      : p.movementDeleted
        ? this.i18n.t('lists.payment.lastDeleted')
        : [p.account?.name, p.movementCode].filter(Boolean).join(' ');
    return this.i18n.t('lists.payment.last', {
      amount: this.money(p.amount),
      where,
      who: p.by?.nickname ?? '—',
    });
  }

  async open(): Promise<void> {
    await this.payments.refresh();
    const d = this.data();
    if (d) this.dialogData.set(d);
  }
}
