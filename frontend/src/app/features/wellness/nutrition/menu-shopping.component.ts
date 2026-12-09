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
import { Router } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { openModal } from '../../../shared/modal';
import { ToastService } from '../../../shared/toast.service';
import { plusDays } from '../fitness-calc';
import { formatNumber } from '../units';
import { MenuService, MenuWeek, ShoppingLine } from './menu.service';

/**
 * Lista de compras del menú: los ingredientes de las recetas entre dos fechas (ajustados a cuántos comen), con casillas
 * para quitar lo que ya hay en casa, y a qué lista de Compras van (una del grupo o una nueva).
 */
@Component({
  selector: 'oh-menu-shopping',
  imports: [TPipe],
  template: `
    <dialog #dialog aria-labelledby="shop-title">
      <form (submit)="$event.preventDefault(); send()" novalidate>
        <div class="top">
          <h2 id="shop-title">{{ 'wellness.menu.shoppingTitle' | t }}</h2>
          <button type="button" class="oh-btn oh-btn--text" (click)="close()">
            {{ 'wellness.measure.cancel' | t }}
          </button>
        </div>
        <div class="dates">
          <label class="oh-field">
            <span>{{ 'wellness.menu.from' | t }}</span>
            <input
              class="oh-input"
              type="date"
              [value]="from()"
              (change)="setRange($any($event.target).value, to())"
            />
          </label>
          <label class="oh-field">
            <span>{{ 'wellness.menu.to' | t }}</span>
            <input
              class="oh-input"
              type="date"
              [value]="to()"
              (change)="setRange(from(), $any($event.target).value)"
            />
          </label>
        </div>

        @if (loading()) {
          <p class="oh-muted" role="status">{{ 'wellness.menu.loadingShopping' | t }}</p>
        } @else if (!lines().length) {
          <p class="oh-muted">{{ 'wellness.menu.noIngredients' | t }}</p>
        } @else {
          <p class="oh-hint">{{ 'wellness.menu.shoppingHint' | t }}</p>
          <ul class="lines">
            @for (l of lines(); track l.key) {
              <li>
                <label>
                  <input type="checkbox" [checked]="!skip().has(l.key)" (change)="toggle(l.key)" />
                  <span class="name">{{ l.name }}</span>
                  <span class="qty">{{ qty(l) }}</span>
                </label>
              </li>
            }
          </ul>
        }
        @if (missing().length) {
          <p class="oh-hint">
            {{ 'wellness.menu.missingIngredients' | t: { names: missing().join(', ') } }}
          </p>
        }

        <label class="oh-field">
          <span>{{ 'wellness.menu.toList' | t }}</span>
          <select
            class="oh-input"
            [value]="listId()"
            (change)="listId.set($any($event.target).value)"
          >
            @for (l of week().lists; track l.id) {
              <option [value]="l.id">{{ l.name }}</option>
            }
            <option value="">{{ 'wellness.menu.newList' | t }}</option>
          </select>
        </label>
        @if (!listId()) {
          <label class="oh-field">
            <span>{{ 'wellness.menu.listName' | t }}</span>
            <input
              class="oh-input"
              maxlength="80"
              [value]="listName()"
              (input)="listName.set($any($event.target).value)"
            />
          </label>
        }
        @if (error(); as e) {
          <p class="oh-alert is-error" role="alert">{{ e }}</p>
        }
        <button type="submit" class="oh-btn oh-btn--filled" [disabled]="busy() || !chosen()">
          {{ 'wellness.menu.addToList' | t: { n: chosen() } }}
        </button>
      </form>
    </dialog>
  `,
  styleUrl: './menu-shopping.component.scss',
})
export class MenuShoppingComponent {
  readonly familyId = input.required<string>();
  readonly week = input.required<MenuWeek>();
  readonly done = output<void>();
  private readonly service = inject(MenuService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly lines = signal<ShoppingLine[]>([]);
  protected readonly missing = signal<string[]>([]);
  protected readonly skip = signal(new Set<string>());
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly listId = signal('');
  protected readonly listName = signal('');
  protected readonly chosen = computed(
    () => this.lines().filter((l) => !this.skip().has(l.key)).length,
  );

  /** Desde hoy (o el lunes si la semana ya empezó a futuro) hasta el domingo de la semana que se ve */
  open(): void {
    const w = this.week();
    const end = plusDays(w.start, 6);
    this.listId.set(w.lists[0]?.id ?? '');
    this.listName.set(this.i18n.t('wellness.menu.defaultListName'));
    this.error.set(null);
    this.setRange(w.today > w.start && w.today <= end ? w.today : w.start, end);
    openModal(this.dialog().nativeElement);
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected async setRange(from: string, to: string): Promise<void> {
    if (!from || !to) return;
    this.from.set(from);
    this.to.set(to < from ? from : to);
    this.loading.set(true);
    this.error.set(null);
    try {
      const { lines, noIngredients } = await this.service.shopping(
        this.familyId(),
        this.from(),
        this.to(),
      );
      this.lines.set(lines);
      this.missing.set(noIngredients);
      this.skip.set(new Set());
    } catch (err) {
      const e = toApiError(err);
      this.lines.set([]);
      this.error.set(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.menu.needsConnection')
          : this.i18n.error(e.code),
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(key: string): void {
    this.skip.update((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected qty(l: ShoppingLine): string {
    return `${formatNumber(l.amount, this.i18n.locale(), 2)} ${l.unit}`;
  }

  protected async send(): Promise<void> {
    if (!this.listId() && !this.listName().trim()) {
      this.error.set(this.i18n.error('MENU_LIST_NAME_REQUIRED'));
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.service.toList(this.familyId(), {
        from: this.from(),
        to: this.to(),
        listId: this.listId() || null,
        listName: this.listId() ? null : this.listName().trim(),
        skip: [...this.skip()],
      });
      this.close();
      this.done.emit();
      this.toast.show(
        this.i18n.t('wellness.menu.listDone', { added: res.added, updated: res.updated }),
        {
          actionLabel: this.i18n.t('wellness.menu.seeList'),
          action: () => void this.router.navigate(['/listas', res.listId]),
        },
      );
    } catch (err) {
      const e = toApiError(err);
      this.error.set(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.menu.needsConnection')
          : this.i18n.error(e.code),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
