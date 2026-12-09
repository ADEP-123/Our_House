import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmService } from '../../../shared/confirm.service';
import { ToastService } from '../../../shared/toast.service';
import { formatNumber } from '../units';
import { foodWarnings, scaleNutrients, type FoodWarning } from './food-calc';

const NOVA = ['n1', 'n2', 'n3', 'n4'] as const;
import { FoodEntry, FoodsService, FoodsView, foodEntry, genericEntry } from './foods.service';
import { MacroBarComponent } from './macro-bar.component';

/**
 * Ficha de un alimento (genérico o propio): valores de 100 g, de una porción o de los gramos que escribas, origen,
 * Nutri-Score y NOVA, avisos de calidad, favorito y, si es mío, editar o borrar.
 * /bienestar/nutricion/alimentos/generico/:ndb y /bienestar/nutricion/alimentos/:foodId
 */
@Component({
  selector: 'oh-food-page',
  imports: [RouterLink, TPipe, MacroBarComponent],
  templateUrl: './food.page.html',
  styleUrl: './food.page.scss',
})
export class FoodPage implements OnInit {
  private readonly service = inject(FoodsService);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly entry = signal<FoodEntry | null>(null);
  protected readonly view = signal<FoodsView | null>(null);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  /** Cantidad elegida en g o ml */
  protected readonly amount = signal(100);

  async ngOnInit(): Promise<void> {
    const ndb = this.route.snapshot.paramMap.get('ndb');
    const id = this.route.snapshot.paramMap.get('foodId');
    try {
      const view = await this.service.list().catch(() => null);
      this.view.set(view);
      if (ndb) {
        const g = (await this.service.generics()).find((x) => x.id === ndb);
        this.entry.set(g ? genericEntry(g, this.i18n.locale()) : null);
      } else if (id) {
        this.entry.set(foodEntry(await this.service.get(id)));
      }
    } catch {
      this.entry.set(null);
    }
    this.missing.set(!this.entry());
    const first = this.entry()?.portions[0];
    if (first) this.amount.set(first.g);
  }

  protected readonly unit = computed(() => this.entry()?.basis ?? 'g');
  protected readonly values = computed(() => {
    const e = this.entry();
    return e ? scaleNutrients(e, this.amount()) : null;
  });
  protected readonly warnings = computed(() => {
    const e = this.entry();
    return e?.food ? foodWarnings(e) : [];
  });
  protected readonly favorite = computed(
    () => !!this.entry() && !!this.view()?.favorites.includes(this.entry()!.ref),
  );

  protected num(v: number | null, digits = 1): string {
    return v === null ? '—' : formatNumber(v, this.i18n.locale(), digits);
  }

  protected novaText(n: number): string {
    return this.i18n.t(`wellness.nutrition.nova.${NOVA[n - 1] ?? 'n1'}`);
  }

  protected warningText(w: FoodWarning): string {
    return this.i18n.t(`wellness.nutrition.warnings.${w}`);
  }

  protected setAmount(raw: string): void {
    const n = Number(raw.replace(',', '.'));
    if (n > 0 && n <= 5000) this.amount.set(n);
  }

  protected source(): string {
    const f = this.entry()?.food;
    return this.i18n.t(`wellness.nutrition.source.${f ? f.source : 'generic'}`);
  }

  protected offLink(): string | null {
    const f = this.entry()?.food;
    return f?.source === 'off' && f.sourceRef
      ? `https://world.openfoodfacts.org/product/${f.sourceRef}`
      : null;
  }

  protected async toggleFavorite(): Promise<void> {
    const e = this.entry();
    const view = this.view();
    if (!e || !view || view.offline) return;
    try {
      const favorites = await this.service.favorite(e.ref, !this.favorite());
      this.view.set({ ...view, favorites });
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    }
  }

  protected async remove(): Promise<void> {
    const f = this.entry()?.food;
    if (!f) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.nutrition.deleteTitle', { name: f.name }),
      message: this.i18n.t('wellness.nutrition.deleteBody'),
      confirmLabel: this.i18n.t('wellness.custom.delete'),
      cancelLabel: this.i18n.t('wellness.measure.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.service.remove(f.id);
      this.toast.show(this.i18n.t('wellness.nutrition.deleted'));
      await this.router.navigateByUrl('/bienestar/nutricion/alimentos');
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
      this.busy.set(false);
    }
  }
}
