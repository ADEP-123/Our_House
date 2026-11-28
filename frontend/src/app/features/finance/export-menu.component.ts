import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toApiError } from '../../core/api/api-error';
import { I18n } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ToastService } from '../../shared/toast.service';
import { FinanceIoService } from './finance-io.service';
import { Summary } from './finance.models';

type Scope = 'summary' | 'this' | 'all' | 'pick';

/** Lo que muestra el Resumen abierto: se exporta tal cual, con su hoja de resumen en el Excel */
export interface SummaryExport {
  accounts: string[];
  from: string;
  to: string;
  subject: string;
  data: Summary;
}

/** Lo último elegido en este dispositivo (por grupo) */
interface Remembered {
  picked: string[];
  range: boolean;
  from: string;
  to: string;
}

const storageKey = (familyId: string) => `oh_export_${familyId}`;

function remembered(familyId: string): Remembered | null {
  try {
    const raw = localStorage.getItem(storageKey(familyId));
    return raw ? (JSON.parse(raw) as Remembered) : null;
  } catch {
    return null;
  }
}

/**
 * Botón "Exportar" del encabezado de Finanzas, al lado de Importar. Excel o CSV de:
 * - lo del Resumen abierto (sus cuentas y su período, y en el Excel la hoja de resumen),
 * - la cuenta abierta, todas o las que se elijan, con todo el período o entre fechas.
 * Al abrir viene marcado lo de la pestaña abierta ("esta cuenta" o "lo del resumen"); de la vez anterior
 * en el dispositivo recuerda las cuentas elegidas y el período.
 * En el celular el menú se abre como hoja desde abajo.
 */
@Component({
  selector: 'oh-export-menu',
  imports: [TPipe],
  template: `
    <details class="menu-wrap" #details (toggle)="opened()">
      <summary class="oh-btn oh-btn--text" [attr.aria-busy]="busy()">
        {{ (busy() ? 'finance.io.exporting' : 'finance.io.export') | t }}
      </summary>
      <div class="menu" role="group" [attr.aria-label]="'finance.io.export' | t">
        <fieldset>
          <legend>{{ 'finance.io.scopeTitle' | t }}</legend>
          @if (summary(); as s) {
            <label class="opt">
              <input
                type="radio"
                name="scope"
                [checked]="scope() === 'summary'"
                (change)="scope.set('summary')"
              />
              {{ 'finance.io.scopeSummary' | t: { from: s.from, to: s.to } }}
            </label>
          }
          @if (currentName(); as name) {
            <label class="opt">
              <input
                type="radio"
                name="scope"
                [checked]="scope() === 'this'"
                (change)="scope.set('this')"
              />
              {{ 'finance.io.scopeThis' | t: { name: name } }}
            </label>
          }
          <label class="opt">
            <input
              type="radio"
              name="scope"
              [checked]="scope() === 'all'"
              (change)="scope.set('all')"
            />
            {{ 'finance.io.scopeAll' | t }}
          </label>
          <label class="opt">
            <input
              type="radio"
              name="scope"
              [checked]="scope() === 'pick'"
              (change)="scope.set('pick')"
            />
            {{ 'finance.io.scopePick' | t }}
          </label>
          @if (scope() === 'pick') {
            <div class="picks">
              @for (a of choices(); track a.id) {
                <label class="opt">
                  <input type="checkbox" [checked]="picked().has(a.id)" (change)="toggle(a.id)" />
                  {{ a.name }}
                </label>
              }
            </div>
          }
        </fieldset>
        @if (scope() !== 'summary') {
          <fieldset>
            <legend>{{ 'finance.io.periodTitle' | t }}</legend>
            <label class="opt">
              <input type="radio" name="period" [checked]="!range()" (change)="range.set(false)" />
              {{ 'finance.io.periodAll' | t }}
            </label>
            <label class="opt">
              <input type="radio" name="period" [checked]="range()" (change)="range.set(true)" />
              {{ 'finance.io.periodRange' | t }}
            </label>
            @if (range()) {
              <div class="dates">
                <label>
                  <span>{{ 'finance.io.from' | t }}</span>
                  <input
                    class="oh-input"
                    type="date"
                    [value]="fromDate()"
                    (input)="fromDate.set($any($event.target).value)"
                  />
                </label>
                <label>
                  <span>{{ 'finance.io.to' | t }}</span>
                  <input
                    class="oh-input"
                    type="date"
                    [value]="toDate()"
                    (input)="toDate.set($any($event.target).value)"
                  />
                </label>
              </div>
            }
          </fieldset>
        }
        @if (problem(); as p) {
          <p class="problem" role="alert">{{ p | t }}</p>
        }
        <p class="legend">{{ 'finance.io.formatTitle' | t }}</p>
        <button
          type="button"
          class="format"
          [disabled]="busy() || !!problem()"
          (click)="run('xlsx')"
        >
          <strong>Excel</strong>
          <small>{{
            (scope() === 'summary' ? 'finance.io.xlsxSummaryHint' : 'finance.io.xlsxHint') | t
          }}</small>
        </button>
        <button
          type="button"
          class="format"
          [disabled]="busy() || !!problem()"
          (click)="run('csv')"
        >
          <strong>CSV</strong>
          <small>{{ 'finance.io.csvHint' | t }}</small>
        </button>
        <button type="button" class="oh-btn oh-btn--text close" (click)="close()">
          {{ 'finance.io.close' | t }}
        </button>
      </div>
    </details>
  `,
  styleUrl: './export-menu.scss',
})
export class ExportMenuComponent {
  readonly familyId = input.required<string>();
  /** Cuentas que se pueden exportar (las de las pestañas) */
  readonly choices = input<{ id: string; name: string }[]>([]);
  /** Cuenta de la pestaña abierta (null en el Resumen) */
  readonly current = input<string | null>(null);
  /** Resumen abierto */
  readonly summary = input<SummaryExport | null>(null);

  private readonly io = inject(FinanceIoService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);
  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>('details');
  protected readonly busy = signal(false);

  protected readonly scope = signal<Scope>('this');
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly range = signal(false);
  protected readonly fromDate = signal('');
  protected readonly toDate = signal('');

  protected readonly currentName = computed(
    () => this.choices().find((a) => a.id === this.current())?.name ?? null,
  );

  /** Cuentas que se van a exportar (en el orden de las pestañas) */
  private readonly selected = computed<string[]>(() => {
    const list = this.choices();
    switch (this.scope()) {
      case 'summary':
        return this.summary()?.accounts ?? [];
      case 'this':
        return this.current() ? [this.current()!] : [];
      case 'all':
        return list.map((a) => a.id);
      case 'pick':
        return list.filter((a) => this.picked().has(a.id)).map((a) => a.id);
    }
  });

  protected readonly problem = computed(() => {
    if (!this.selected().length) return 'finance.io.pickNone' as const;
    const from = this.fromDate();
    const to = this.toDate();
    if (this.scope() !== 'summary' && this.range() && from && to && from > to)
      return 'finance.io.rangeInvalid' as const;
    return null;
  });

  /** Al abrir: lo de la pestaña abierta, con las cuentas elegidas y el período de la vez anterior */
  protected opened(): void {
    if (!this.details().nativeElement.open) return;
    const last = remembered(this.familyId());
    const ids = new Set(this.choices().map((a) => a.id));
    this.scope.set(this.summary() ? 'summary' : this.current() ? 'this' : 'all');
    this.picked.set(new Set((last?.picked ?? []).filter((id) => ids.has(id))));
    this.range.set(last?.range ?? false);
    this.fromDate.set(last?.from ?? '');
    this.toDate.set(last?.to ?? '');
  }

  private remember(): void {
    const value: Remembered = {
      picked: [...this.picked()],
      range: this.range(),
      from: this.fromDate(),
      to: this.toDate(),
    };
    try {
      localStorage.setItem(storageKey(this.familyId()), JSON.stringify(value));
    } catch {
      // sin almacenamiento: no se recuerda
    }
  }

  /** Se cierra al tocar fuera o con Esc */
  @HostListener('document:click', ['$event'])
  protected outside(event: Event): void {
    if (!this.details().nativeElement.contains(event.target as Node)) this.close();
  }

  @HostListener('document:keydown.escape')
  protected close(): void {
    this.details().nativeElement.open = false;
  }

  protected toggle(id: string): void {
    const next = new Set(this.picked());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.picked.set(next);
  }

  /** Nombre del archivo: el resumen, la cuenta, "Todas las cuentas", hasta 3 nombres o "5 cuentas" */
  private fileSubject(): string {
    const scope = this.scope();
    if (scope === 'summary') return this.summary()!.subject;
    if (scope === 'all') return this.i18n.t('finance.io.subjectAll');
    const ids = this.selected();
    const names = this.choices()
      .filter((a) => ids.includes(a.id))
      .map((a) => a.name);
    return names.length <= 3
      ? names.join(' + ')
      : this.i18n.t('finance.io.subjectMany', { n: names.length });
  }

  protected async run(format: 'xlsx' | 'csv'): Promise<void> {
    if (this.problem()) return;
    const summary = this.scope() === 'summary' ? this.summary() : null;
    const period = !summary && this.range();
    this.busy.set(true);
    try {
      await this.io.download(
        this.familyId(),
        {
          accounts: this.selected(),
          from: summary ? summary.from : period ? this.fromDate() || undefined : undefined,
          to: summary ? summary.to : period ? this.toDate() || undefined : undefined,
        },
        format,
        this.fileSubject(),
        { summary: format === 'xlsx' ? summary?.data : undefined },
      );
      this.remember();
      this.close();
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}
