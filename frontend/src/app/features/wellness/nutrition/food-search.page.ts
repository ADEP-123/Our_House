import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { BarcodeScannerComponent } from './barcode-scanner.component';
import { foodWarnings } from './food-calc';
import { FoodCandidate, FoodsService } from './foods.service';
import { offByBarcode, offSearch } from './off';

type Mode = 'codigo' | 'off' | 'usda';

/**
 * Buscar un alimento afuera para guardarlo como propio: código de barras (cámara o escrito) u Open Food Facts por
 * nombre, o USDA. Al elegir uno se abre el formulario lleno para revisarlo. Si el código ya está en mis alimentos,
 * va directo a su ficha. /bienestar/nutricion/alimentos/buscar?fuente=codigo|off|usda&q=
 */
@Component({
  selector: 'oh-food-search-page',
  imports: [RouterLink, TPipe, BarcodeScannerComponent],
  templateUrl: './food-search.page.html',
  styleUrl: './food-search.page.scss',
})
export class FoodSearchPage implements OnInit {
  private readonly service = inject(FoodsService);
  private readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly mode = signal<Mode>('codigo');
  protected readonly usda = signal(false);
  protected readonly query = signal('');
  protected readonly code = signal('');
  protected readonly scanning = signal(false);
  protected readonly busy = signal(false);
  protected readonly results = signal<FoodCandidate[] | null>(null);
  protected readonly error = signal<string | null>(null);
  /** Código que no está en Open Food Facts */
  protected readonly notFound = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    const m = q.get('fuente') as Mode | null;
    this.mode.set(m === 'off' || m === 'usda' ? m : 'codigo');
    this.query.set(q.get('q') ?? '');
    this.usda.set((await this.service.list().catch(() => null))?.usda ?? false);
    if (this.mode() === 'usda' && !this.usda()) this.mode.set('off');
    if (this.mode() !== 'codigo' && this.query().trim().length >= 2) await this.search();
  }

  protected setMode(m: Mode): void {
    this.mode.set(m);
    this.results.set(null);
    this.error.set(null);
    this.notFound.set(null);
    this.scanning.set(false);
    void this.router.navigate([], {
      queryParams: { fuente: m, q: m === 'codigo' ? null : this.query() || null },
      replaceUrl: true,
    });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async search(): Promise<void> {
    const q = this.query().trim();
    if (q.length < 2) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.results.set(
        this.mode() === 'usda'
          ? await this.service.usda(q)
          : await offSearch(q, this.i18n.locale()),
      );
    } catch (err) {
      this.results.set(null);
      const code = toApiError(err).code;
      this.error.set(
        this.mode() === 'off' ? this.i18n.t('wellness.nutrition.offError') : this.i18n.error(code),
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Código leído o escrito: primero mis alimentos, luego Open Food Facts */
  protected async lookup(raw: string): Promise<void> {
    const code = raw.replace(/\D/g, '');
    this.scanning.set(false);
    this.code.set(code);
    this.notFound.set(null);
    this.error.set(null);
    if (!/^\d{6,14}$/.test(code)) {
      this.error.set(this.i18n.error('FOOD_BARCODE_INVALID'));
      return;
    }
    this.busy.set(true);
    try {
      const mine = (await this.service.list()).foods.find((f) => f.barcode === code);
      if (mine) {
        await this.router.navigate(['/bienestar/nutricion/alimentos', mine.id]);
        return;
      }
      const found = await offByBarcode(code, this.i18n.locale());
      if (found) this.pick(found);
      else this.notFound.set(code);
    } catch {
      this.error.set(this.i18n.t('wellness.nutrition.offError'));
    } finally {
      this.busy.set(false);
    }
  }

  protected pick(c: FoodCandidate): void {
    void this.router.navigate(['/bienestar/nutricion/alimentos/nuevo'], {
      state: { candidate: c },
    });
  }

  protected createWithCode(code: string): void {
    void this.router.navigate(['/bienestar/nutricion/alimentos/nuevo'], {
      state: { barcode: code },
    });
  }

  protected line(c: FoodCandidate): string {
    return this.i18n.t(
      c.basis === 'ml' ? 'wellness.nutrition.kcal100ml' : 'wellness.nutrition.kcal100g',
      {
        kcal: c.kcal,
      },
    );
  }

  protected flagged(c: FoodCandidate): boolean {
    return c.incomplete || foodWarnings(c).length > 0;
  }
}
