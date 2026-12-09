import { Component, ElementRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { WellnessPracticeBannerComponent } from './tutorial/wellness-practice-banner.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { ToastService } from '../../shared/toast.service';
import {
  ACTIVITIES,
  GOAL_ADJUST,
  GOALS,
  ageOn,
  fitnessPlan,
  type Activity,
  type Goal,
  type Sex,
} from './fitness-calc';
import {
  decimalForInput,
  defaultUnits,
  feetInches,
  formatNumber,
  formatWeightDelta,
  fromFeetInches,
  parseDecimal,
  toKg,
  weightIn,
  weightUnit,
} from './units';
import { FitnessMe, ShareMode, Units } from './wellness.models';
import { WellnessService } from './wellness.service';

const ACTIVITY_KEYS: Record<Activity, { name: TranslationKey; hint: TranslationKey }> = {
  sedentary: { name: 'wellness.form.sedentary', hint: 'wellness.form.sedentaryHint' },
  light: { name: 'wellness.form.light', hint: 'wellness.form.lightHint' },
  moderate: { name: 'wellness.form.moderate', hint: 'wellness.form.moderateHint' },
  active: { name: 'wellness.form.active', hint: 'wellness.form.activeHint' },
  very_active: { name: 'wellness.form.veryActive', hint: 'wellness.form.veryActiveHint' },
};

/** Frecuencias rápidas del recordatorio de pesaje (días) */
/** Errores de la API que pertenecen a un campo: se muestran junto a él */
const FIELD_OF: Record<string, string> = {
  FITNESS_TARGET_DIRECTION: 'targetWeightKg',
  FITNESS_TARGET_DATE_PAST: 'targetDate',
  FITNESS_BIRTH_INVALID: 'birthDate',
};

const WEIGH_PRESETS: { days: number; label: TranslationKey }[] = [
  { days: 1, label: 'wellness.form.daily' },
  { days: 7, label: 'wellness.form.weekly' },
  { days: 14, label: 'wellness.form.biweekly' },
];

/**
 * Crear o editar el perfil físico: unidades, datos, actividad, objetivo (con vista previa de las
 * calorías), recordatorio de pesaje y con quién compartir. /bienestar/perfil
 */
@Component({
  selector: 'oh-profile-edit-page',
  imports: [RouterLink, TPipe, WellnessPracticeBannerComponent],
  templateUrl: './profile-edit.page.html',
  styleUrl: './profile-edit.page.scss',
})
export class ProfileEditPage implements OnInit {
  private readonly service = inject(WellnessService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;

  protected readonly me = signal<FitnessMe | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);

  protected readonly units = signal<Units>('metric');
  protected readonly sex = signal<Sex | null>(null);
  protected readonly birthDate = signal('');
  protected readonly heightText = signal('');
  protected readonly feet = signal('');
  protected readonly inches = signal('');
  protected readonly weightText = signal('');
  protected readonly activity = signal<Activity>('light');
  protected readonly goal = signal<Goal>('maintain');
  protected readonly targetText = signal('');
  protected readonly targetDate = signal('');
  protected readonly adjustPct = signal<number | null>(null);
  protected readonly weighEveryDays = signal(7);
  protected readonly customEvery = signal(false);
  protected readonly weighWeekday = signal<number | null>(null);
  protected readonly weighHour = signal(8);
  protected readonly shareMode = signal<ShareMode>('private');
  protected readonly shareNumbers = signal(false);
  protected readonly addTrainingKcal = signal(false);
  protected readonly viewers = signal<Set<string>>(new Set());

  protected readonly activities = ACTIVITIES.map((id) => ({ id, ...ACTIVITY_KEYS[id] }));
  protected readonly goals = GOALS;
  protected readonly weighPresets = WEIGH_PRESETS;
  protected readonly hours = Array.from({ length: 24 }, (_, h) => h);
  protected readonly weekdays = Array.from({ length: 7 }, (_, d) => d);

  protected readonly creating = computed(() => !this.me()?.profile);
  protected readonly today = computed(
    () => this.me()?.today ?? new Date().toISOString().slice(0, 10),
  );
  protected readonly wUnit = computed(() => weightUnit(this.units()));
  protected readonly withTarget = computed(() => this.goal() === 'lose' || this.goal() === 'gain');

  protected readonly heightCm = computed(() => {
    if (this.units() === 'metric') return parseDecimal(this.heightText());
    const ft = parseDecimal(this.feet());
    const inch = parseDecimal(this.inches() || '0');
    return ft === null || inch === null ? null : fromFeetInches(ft, inch);
  });
  private readonly typedWeightKg = computed(() => {
    const n = parseDecimal(this.weightText());
    return n === null ? null : toKg(n, this.units());
  });
  private readonly targetKg = computed(() => {
    const n = parseDecimal(this.targetText());
    return n === null || !this.withTarget() ? null : toKg(n, this.units());
  });

  /** Modo hábitos: supervisado (lo dice el servidor) o menor de 18 según la fecha escrita */
  protected readonly habits = computed<'supervised' | 'minor' | null>(() => {
    if (this.me()?.habits === 'supervised') return 'supervised';
    const birth = this.birthDate();
    return /^\d{4}-\d{2}-\d{2}$/.test(birth) && ageOn(birth, this.today()) < 18 ? 'minor' : null;
  });

  protected readonly recommendedPct = computed(() => GOAL_ADJUST[this.goal()]);
  protected readonly shownPct = computed(() => this.adjustPct() ?? this.recommendedPct());

  /** Vista previa con la misma cuenta del servidor */
  protected readonly preview = computed(() => {
    const sex = this.sex();
    const height = this.heightCm();
    const birth = this.birthDate();
    if (!sex || !height || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
    const today = this.today();
    const typed = this.typedWeightKg();
    const list = (this.me()?.measurements ?? [])
      .filter((m) => !(typed !== null && m.date === today))
      .map((m) => ({
        date: m.date,
        weightKg: m.weightKg,
        bodyFatPct: m.bodyFatPct,
        waistCm: m.waistCm,
        neckCm: m.neckCm,
        hipCm: m.hipCm,
      }));
    if (typed !== null)
      list.push({
        date: today,
        weightKg: typed,
        bodyFatPct: null,
        waistCm: null,
        neckCm: null,
        hipCm: null,
      });
    const plan = fitnessPlan(
      {
        sex,
        birthDate: birth,
        heightCm: height,
        activity: this.activity(),
        goal: this.habits() ? 'maintain' : this.goal(),
        targetWeightKg: this.habits() ? null : this.targetKg(),
        targetDate:
          this.withTarget() && this.targetKg() !== null ? this.targetDate() || null : null,
        adjustPct: this.adjustPct(),
        goalStartedOn: today,
      },
      list,
      today,
      this.habits() !== null,
    );
    return plan.energy;
  });

  async ngOnInit(): Promise<void> {
    try {
      const me = await this.service.me();
      this.me.set(me);
      this.fill(me);
    } catch (err) {
      this.loadError.set(this.i18n.error(toApiError(err).code));
    }
  }

  private fill(me: FitnessMe): void {
    const p = me.profile;
    const locale = this.i18n.locale();
    const units = p?.units ?? defaultUnits(locale);
    this.units.set(units);
    if (!p) return;
    this.sex.set(p.sex);
    this.birthDate.set(p.birthDate);
    this.setHeight(p.heightCm, units);
    this.activity.set(p.activity);
    this.goal.set(p.goal);
    this.targetText.set(
      p.targetWeightKg === null ? '' : decimalForInput(weightIn(p.targetWeightKg, units), locale),
    );
    this.targetDate.set(p.targetDate ?? '');
    this.adjustPct.set(p.adjustPct);
    this.weighEveryDays.set(p.weighEveryDays);
    this.customEvery.set(!WEIGH_PRESETS.some((w) => w.days === p.weighEveryDays));
    this.weighWeekday.set(p.weighWeekday);
    this.weighHour.set(p.weighHour);
    this.shareMode.set(p.shareMode);
    this.shareNumbers.set(p.shareNumbers);
    this.addTrainingKcal.set(p.addTrainingKcal);
    this.viewers.set(new Set(p.viewers));
  }

  private setHeight(cm: number | null, units: Units): void {
    const locale = this.i18n.locale();
    if (cm === null) return;
    if (units === 'metric') this.heightText.set(decimalForInput(Math.round(cm), locale));
    else {
      const { feet, inches } = feetInches(cm);
      this.feet.set(String(feet));
      this.inches.set(String(inches));
    }
  }

  /** Cambiar de unidad convierte lo que ya está escrito */
  protected setUnits(units: Units): void {
    const old = this.units();
    if (old === units) return;
    const locale = this.i18n.locale();
    const height = this.heightCm();
    const convert = (text: string) => {
      const n = parseDecimal(text);
      return n === null ? text : decimalForInput(weightIn(toKg(n, old), units), locale);
    };
    this.weightText.set(convert(this.weightText()));
    this.targetText.set(convert(this.targetText()));
    this.units.set(units);
    this.setHeight(height, units);
  }

  protected setGoal(goal: Goal): void {
    this.goal.set(goal);
    this.adjustPct.set(null);
  }

  protected setPreset(days: number): void {
    this.customEvery.set(false);
    this.weighEveryDays.set(days);
    if (days !== 7) this.weighWeekday.set(null);
  }

  protected toggleViewer(id: string): void {
    this.viewers.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected fieldError(name: string): string | null {
    const code = this.fieldErrors()[name];
    if (!code) return null;
    return code === 'REQUIRED' ? this.i18n.t('wellness.form.required') : this.i18n.error(code);
  }

  protected async save(): Promise<void> {
    const sex = this.sex();
    const height = this.heightCm();
    const missing: Record<string, string> = {};
    if (!sex) missing['sex'] = 'REQUIRED';
    if (!this.birthDate()) missing['birthDate'] = 'REQUIRED';
    if (height === null) missing['heightCm'] = 'FITNESS_HEIGHT_INVALID';
    if (this.weightText().trim() && this.typedWeightKg() === null)
      missing['weightKg'] = 'FITNESS_WEIGHT_INVALID';
    if (this.withTarget() && this.targetText().trim() && this.targetKg() === null)
      missing['targetWeightKg'] = 'FITNESS_TARGET_INVALID';
    if (Object.keys(missing).length) {
      this.fieldErrors.set(missing);
      this.error.set(null);
      this.showFirstError();
      return;
    }
    const habits = this.habits() !== null;
    const input = {
      sex: sex!,
      birthDate: this.birthDate(),
      heightCm: height!,
      activity: this.activity(),
      units: this.units(),
      goal: habits ? ('maintain' as const) : this.goal(),
      targetWeightKg: habits ? null : this.targetKg(),
      targetDate:
        !habits && this.withTarget() && this.targetKg() !== null ? this.targetDate() || null : null,
      adjustPct: habits || this.goal() === 'maintain' ? null : this.adjustPct(),
      shareMode: this.shareMode(),
      shareNumbers: this.shareMode() !== 'private' && this.shareNumbers(),
      addTrainingKcal: this.addTrainingKcal(),
      viewers: this.shareMode() === 'members' ? [...this.viewers()] : [],
      weighEveryDays: this.weighEveryDays(),
      weighWeekday: this.weighEveryDays() === 7 ? this.weighWeekday() : null,
      weighHour: this.weighHour(),
      ...(this.typedWeightKg() !== null ? { weightKg: this.typedWeightKg() } : {}),
    };
    this.busy.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      await this.service.saveProfile(input);
      this.toast.show(this.i18n.t('wellness.form.saved'));
      await this.router.navigateByUrl('/bienestar');
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'VALIDATION') this.fieldErrors.set(e.fields);
      else if (FIELD_OF[e.code]) this.fieldErrors.set({ [FIELD_OF[e.code]!]: e.code });
      else this.error.set(this.i18n.error(e.code));
    } finally {
      this.busy.set(false);
    }
    this.showFirstError();
  }

  /** Lleva la vista al primer error (el formulario es largo, sobre todo en el celular) */
  private showFirstError(): void {
    setTimeout(() =>
      this.host
        .querySelector('.oh-error, .oh-alert.is-error')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
  }

  // ---------- Textos ----------

  protected goalName(g: Goal): string {
    return this.i18n.t(`wellness.goals.${g}`);
  }

  protected goalHint(g: Goal): string {
    return this.i18n.t(`wellness.goalHints.${g}`);
  }

  protected pct(n: number): string {
    return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} %`;
  }

  protected num(n: number): string {
    return formatNumber(n, this.i18n.locale(), 0);
  }

  protected delta(kg: number): string {
    return formatWeightDelta(kg, this.units(), this.i18n.locale());
  }

  protected weekdayName(d: number): string {
    // 2026-11-01 fue domingo
    return new Date(Date.UTC(2026, 10, 1 + d, 12)).toLocaleDateString(this.i18n.locale(), {
      weekday: 'long',
      timeZone: 'UTC',
    });
  }

  protected hourName(h: number): string {
    return new Date(Date.UTC(2026, 0, 1, h)).toLocaleTimeString(this.i18n.locale(), {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
    });
  }

  protected dateLabel(iso: string): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
