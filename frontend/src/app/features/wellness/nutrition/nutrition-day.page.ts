import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { localToday } from '../../finance/finance-logic';
import { plusDays } from '../fitness-calc';
import { hideNumbers } from '../numbers-mode';
import { formatNumber } from '../units';
import { WellnessNavComponent } from '../wellness-nav.component';
import { FIBER_REF, SODIUM_MAX, kcalAlert, sumNutrients } from './food-calc';
import { LogAddComponent } from './log-add.component';
import { MacroBarComponent } from './macro-bar.component';
import { NutritionTabsComponent } from './nutrition-tabs.component';
import { SharePromptComponent } from './share-prompt.component';
import {
  DayView,
  LogEntry,
  LogItem,
  MealShare,
  NutritionLogService,
  Summary,
  toItem,
  withEntries,
} from './nutrition-log.service';
import { WellnessTour } from '../tutorial/wellness-tour';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { TutorialButtonComponent } from '../../tutorial/tutorial-button.component';

/**
 * Registro del día: calorías contra la meta (más el entrenamiento si la persona lo activó), macros, fibra y sodio
 * como referencia, agua con vaso y botella, lo anotado por comida, "Terminé por hoy" y el promedio de la semana o
 * del mes. Supervisados: solo hábitos (comidas anotadas y agua). /bienestar/nutricion?fecha=AAAA-MM-DD
 */
@Component({
  selector: 'oh-nutrition-day-page',
  imports: [
    RouterLink,
    TPipe,
    WellnessNavComponent,
    NutritionTabsComponent,
    MacroBarComponent,
    LogAddComponent,
    SharePromptComponent,
    TutorialButtonComponent,
    WellnessPracticeBannerComponent,
  ],
  templateUrl: './nutrition-day.page.html',
  styleUrls: ['./nutrition-day.page.scss', './nutrition-day-bottom.scss'],
})
export class NutritionDayPage implements OnInit {
  private readonly service = inject(NutritionLogService);
  private readonly tour = inject(WellnessTour);
  private readonly practice = inject(PracticeMode);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly adder = viewChild.required(LogAddComponent);

  protected readonly day = signal<DayView | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  /** Comida abierta en "Anotar" */
  private readonly openMeal = signal('');
  /** Comida que se está guardando con nombre (idea b) */
  protected readonly naming = signal<string | null>(null);
  protected readonly mealName = signal('');
  protected readonly range = signal<'week' | 'month'>('week');
  protected readonly summary = signal<Summary | null>(null);
  protected readonly fiberRef = FIBER_REF;
  protected readonly localDate = localToday();
  protected readonly sodiumMax = SODIUM_MAX;

  constructor() {
    // Al terminar de enviar lo anotado sin conexión, se vuelve a leer el día
    effect(() => {
      if (this.service.queue.synced() > 0) untracked(() => void this.reload());
    });
    // Al entrar o salir de la práctica del tutorial: el día de práctica o el real (la primera carga es la de ngOnInit)
    let first = true;
    effect(() => {
      this.practice.revision();
      if (first) {
        first = false;
        return;
      }
      untracked(() => void this.init());
    });
  }

  async ngOnInit(): Promise<void> {
    // La primera vez en Bienestar, la vuelta rápida; después, el tutorial de Nutrición
    this.tour.offer('wellness-nutrition');
    await this.init();
  }

  private async init(): Promise<void> {
    const fecha = this.route.snapshot.queryParamMap.get('fecha');
    const asked = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null;
    await this.load(asked ?? this.localDate);
    // "Hoy" es el de la zona horaria del perfil, que puede no ser la del dispositivo
    const d = this.day();
    if (!asked && d && d.date !== d.today) await this.load(d.today);
    await this.loadSummary('week');
  }

  protected async load(date: string): Promise<void> {
    this.state.set(this.day() ? 'ready' : 'loading');
    const revision = this.practice.revision();
    try {
      const day = await this.service.day(date);
      // Una respuesta que llega después de entrar o salir de la práctica ya no sirve
      if (revision !== this.practice.revision()) return;
      this.day.set(day);
      if (!this.practice.active() && day.habits !== (this.tour.habits() !== null))
        this.tour.habits.set(day.habits ? 'supervised' : null);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private reload(): Promise<void> {
    const d = this.day();
    return d ? this.load(d.date) : Promise.resolve();
  }

  protected async loadSummary(range: 'week' | 'month'): Promise<void> {
    this.range.set(range);
    this.summary.set(await this.service.summary(range));
  }

  // Fecha
  protected readonly canNext = computed(() => {
    const d = this.day();
    return !!d && d.date < plusDays(d.today, 1);
  });

  protected go(delta: number): void {
    const d = this.day();
    if (!d) return;
    this.goTo(plusDays(d.date, delta));
  }

  protected goTo(date: string): void {
    void this.router.navigate([], {
      queryParams: { fecha: date === this.day()?.today ? null : date },
      replaceUrl: true,
    });
    void this.load(date);
  }

  protected readonly dateLabel = computed(() => {
    const d = this.day();
    if (!d) return '';
    const long = new Intl.DateTimeFormat(this.i18n.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${d.date}T00:00:00Z`));
    const rel =
      d.date === d.today
        ? 'wellness.log.today'
        : d.date === plusDays(d.today, -1)
          ? 'wellness.log.yesterday'
          : d.date === plusDays(d.today, 1)
            ? 'wellness.log.tomorrow'
            : null;
    return rel ? `${this.i18n.t(rel)} · ${long}` : long;
  });

  // Calorías y macros
  protected num(v: number | null, digits = 0): string {
    return v === null ? '—' : formatNumber(v, this.i18n.locale(), digits);
  }

  /** Meta del día con lo que suma el entrenamiento */
  protected readonly goal = computed(() => {
    const t = this.day()?.target;
    return t ? t.kcal + t.trainingKcal : null;
  });

  /** Modo sin números: barras sin cifras de calorías ni gramos */
  protected readonly plain = hideNumbers();
  protected readonly alert = computed(() => kcalAlert(this.day()?.totals.kcal ?? 0, this.goal()));

  protected readonly pct = computed(() => {
    const g = this.goal();
    return g ? Math.min(100, Math.round(((this.day()?.totals.kcal ?? 0) / g) * 100)) : 0;
  });

  protected readonly macros = computed(() => {
    const d = this.day();
    if (!d?.target) return [];
    return (['protein', 'carbs', 'fat'] as const).map((key) => {
      const eaten = d.totals[key];
      const goal = d.target![key];
      return { key, eaten, goal, pct: goal ? Math.min(100, Math.round((eaten / goal) * 100)) : 0 };
    });
  });

  protected macroName(key: 'protein' | 'carbs' | 'fat'): string {
    return this.i18n.t(`wellness.energy.${key}`);
  }

  /** Las comidas con lo anotado; lo de una comida que ya no existe (se quitó en Ajustes) va al final */
  protected readonly meals = computed(() => {
    const d = this.day();
    if (!d) return [];
    const ids = new Set(d.meals.map((m) => m.id));
    const list = d.meals.map((m) => ({ ...m, entries: d.entries.filter((e) => e.meal === m.id) }));
    const other = d.entries.filter((e) => !ids.has(e.meal));
    if (other.length)
      list.push({ id: other[0]!.meal, name: this.i18n.t('wellness.log.other'), entries: other });
    return list.map((m) => ({ ...m, kcal: sumNutrients(m.entries).kcal }));
  });

  protected readonly mealsLogged = computed(
    () => this.meals().filter((m) => m.entries.length).length,
  );

  protected amount(e: LogEntry): string {
    if (e.label) return e.label;
    if (e.amount === null) return this.i18n.t('wellness.log.modes.quick');
    if (e.unit === 'serving')
      return this.i18n.t(e.amount === 1 ? 'wellness.log.oneServing' : 'wellness.log.nServings', {
        n: this.num(e.amount, 1),
      });
    return `${this.num(e.amount, 0)} ${e.unit}`;
  }

  // Cambios: se ven al instante; si el servidor los rechaza, se deshacen
  private async apply(
    next: DayView,
    op: (d: DayView) => Promise<{ offline: boolean }>,
  ): Promise<boolean> {
    const prev = this.day();
    this.day.set(next);
    try {
      const { offline } = await op(next);
      if (offline) this.toast.show(this.i18n.t('wellness.log.savedOffline'));
      return true;
    } catch (err) {
      this.day.set(prev);
      this.toast.show(this.i18n.error(toApiError(err).code));
      return false;
    }
  }

  protected add(mealId: string): void {
    this.openMeal.set(mealId);
    this.adder().open(mealId);
  }

  protected async onAdded(items: LogItem[]): Promise<void> {
    for (const item of items) {
      const d = this.day();
      if (!d) return;
      const entry: LogEntry = {
        ...item,
        id: crypto.randomUUID(),
        date: d.date,
        meal: this.openMeal(),
      };
      await this.apply(withEntries(d, [...d.entries, entry]), (next) =>
        this.service.saveEntry(entry, next),
      );
    }
  }

  protected async remove(e: LogEntry): Promise<void> {
    const d = this.day();
    if (!d) return;
    const ok = await this.apply(
      withEntries(
        d,
        d.entries.filter((x) => x.id !== e.id),
      ),
      (next) => this.service.removeEntry(e.id, next),
    );
    if (!ok) return;
    this.toast.show(this.i18n.t('wellness.log.removed', { name: e.name }), {
      actionLabel: this.i18n.t('wellness.log.undo'),
      action: () => {
        const now = this.day();
        if (now?.date === e.date)
          void this.apply(withEntries(now, [...now.entries, e]), (next) =>
            this.service.saveEntry(e, next),
          );
      },
    });
  }

  // Agua
  protected readonly waterPct = computed(() => {
    const w = this.day()?.water;
    return w ? Math.min(100, Math.round((w.ml / w.goal) * 100)) : 0;
  });

  protected liters(ml: number): string {
    return formatNumber(ml / 1000, this.i18n.locale(), 2);
  }

  protected water(delta: number): void {
    const d = this.day();
    if (!d) return;
    const ml = Math.max(0, Math.min(20000, d.water.ml + delta));
    if (ml === d.water.ml) return;
    void this.apply({ ...d, water: { ...d.water, ml } }, (next) =>
      this.service.saveDay({ waterMl: ml }, next),
    );
  }

  // Terminé por hoy (idea e)
  protected setClosed(closed: boolean): void {
    const d = this.day();
    if (!d) return;
    void this.apply({ ...d, closed }, (next) => this.service.saveDay({ closed }, next));
  }

  // Comida familiar
  protected readonly answering = signal(false);

  /** Nombre de la comida del aviso en mi registro (la misma id, o la primera si no la tengo) */
  protected shareMeal(sh: MealShare): string {
    const meals = this.day()?.meals ?? [];
    return (meals.find((m) => m.id === sh.meal) ?? meals[0])?.name ?? '';
  }

  protected async answer(
    sh: MealShare,
    body: { amount: number; unit: 'serving' | 'g' } | { skip: true },
  ): Promise<void> {
    this.answering.set(true);
    try {
      this.day.set(await this.service.answerShare(sh.id, body));
    } catch (err) {
      const e = toApiError(err);
      this.toast.show(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.share.needsConnection')
          : this.i18n.error(e.code),
      );
    } finally {
      this.answering.set(false);
    }
  }

  protected async onShared(s: { recipeId: string; to: string[] }): Promise<void> {
    const d = this.day();
    if (!d) return;
    try {
      await this.service.share({ date: d.date, meal: this.openMeal(), ...s });
      this.toast.show(this.i18n.t('wellness.share.sent', { n: s.to.length }));
    } catch (err) {
      const e = toApiError(err);
      this.toast.show(
        e.code === 'NETWORK'
          ? this.i18n.t('wellness.share.needsConnection')
          : this.i18n.error(e.code),
      );
    }
  }

  // Guardar una comida con nombre (idea b)
  protected startNaming(mealId: string, name: string): void {
    this.naming.set(mealId);
    this.mealName.set(name);
  }

  protected async saveMeal(entries: LogEntry[]): Promise<void> {
    const name = this.mealName().trim().slice(0, 60);
    if (!name) return;
    try {
      await this.service.saveMeal(name, entries.map(toItem));
      this.naming.set(null);
      this.toast.show(this.i18n.t('wellness.log.mealSaved', { name }));
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    }
  }
}
