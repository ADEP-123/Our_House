import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toApiError } from '../../core/api/api-error';
import { I18n } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { openModal } from '../../shared/modal';
import { formatMoney } from '../lists/item-logic';
import { CurrencyMode, CurrencyPreview } from './finance.models';
import { FinanceService } from './finance.service';

/**
 * Confirmar el cambio de moneda de una cuenta con movimientos: convertir los montos con la tasa de hoy
 * (cada movimiento conserva su equivalente en la moneda del grupo) o solo cambiar la moneda (los montos ya
 * estaban en la nueva). Muestra el antes y el después. open() devuelve el modo elegido o null si se cancela.
 */
@Component({
  selector: 'oh-currency-change-dialog',
  imports: [TPipe],
  templateUrl: './currency-change-dialog.component.html',
  styleUrl: './currency-change-dialog.scss',
})
export class CurrencyChangeDialogComponent {
  private readonly finance = inject(FinanceService);
  private readonly i18n = inject(I18n);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly name = signal('');
  protected readonly preview = signal<CurrencyPreview | null>(null);
  protected readonly mode = signal<CurrencyMode>('convert');
  protected readonly error = signal<string | null>(null);
  private resolve: ((mode: CurrencyMode | null) => void) | null = null;

  /** "1 USD = 4.200 COP": la tasa en el sentido en que es mayor que 1 */
  protected readonly rateText = computed(() => {
    const p = this.preview();
    if (!p?.rate) return '';
    const direct = p.rate >= 1;
    const value = direct ? p.rate : 1 / p.rate;
    // 6 cifras significativas: al invertir la tasa guardada (10 decimales) no salen restos como 4200,0007
    const shown = value.toLocaleString(this.i18n.locale(), { maximumSignificantDigits: 6 });
    return `1 ${direct ? p.from : p.to} = ${shown} ${direct ? p.to : p.from}`;
  });
  protected readonly toGroup = computed(() => {
    const p = this.preview();
    return !!p && p.to === p.groupCurrency;
  });

  /** @returns el modo elegido, o null si se cancela */
  async open(accountId: string, accountName: string, to: string): Promise<CurrencyMode | null> {
    this.name.set(accountName);
    this.preview.set(null);
    this.error.set(null);
    openModal(this.dialog().nativeElement);
    try {
      const p = await this.finance.currencyPreview(accountId, to);
      this.preview.set(p);
      // Sin tasa de hoy no se puede convertir
      this.mode.set(p.rate ? 'convert' : 'relabel');
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
    return new Promise((resolve) => (this.resolve = resolve));
  }

  protected money(n: number | null, currency: string): string {
    return n === null ? '—' : formatMoney(n, currency, this.i18n.locale());
  }

  protected confirm(): void {
    const done = this.resolve;
    this.resolve = null;
    this.dialog().nativeElement.close();
    done?.(this.mode());
  }

  protected cancel(): void {
    this.dialog().nativeElement.close();
  }

  /** Cerrado con Cancelar, Escape o fuera: no se cambia nada */
  protected onClosed(): void {
    const done = this.resolve;
    this.resolve = null;
    done?.(null);
  }
}
