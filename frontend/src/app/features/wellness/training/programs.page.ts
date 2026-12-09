import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import type { HabitsReason } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { WEEKDAYS, type Place } from './training-calc';
import { weekdayNames } from './training-format';
import { ProgramGoal, ProgramId, ProgramResult, TrainingService } from './training.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

/** Días de entrenamiento de cada programa (para dibujar la semana en la tarjeta) */
const PROGRAM_DAYS: Record<ProgramId, number[]> = {
  first_time: [1, 3, 5],
  recovery: [1, 3, 5],
  upper_lower: [1, 2, 4, 5],
  ppl3: [1, 3, 5],
  ppl6: [1, 2, 3, 4, 5, 6],
};
const PROGRAMS = Object.keys(PROGRAM_DAYS) as ProgramId[];
const GOALS: ProgramGoal[] = ['keep', 'lose', 'gain_clean', 'gain_dirty'];

/**
 * Programas para empezar: elegir el programa (por experiencia), dónde entrenas y el objetivo.
 * Crea el plan ya activo; el objetivo puede ajustar las calorías del perfil (no en modo hábitos).
 * /bienestar/entrenamiento/programas
 */
@Component({
  selector: 'oh-programs-page',
  imports: [RouterLink, TPipe, WellnessPracticeBannerComponent],
  templateUrl: './programs.page.html',
  styleUrl: './programs.page.scss',
})
export class ProgramsPage implements OnInit {
  private readonly service = inject(TrainingService);
  private readonly wellness = inject(WellnessService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18n);

  protected readonly programs = PROGRAMS;
  protected readonly weekdays = WEEKDAYS;
  protected readonly program = signal<ProgramId | null>(null);
  protected readonly place = signal<Place>('gym');
  protected readonly goal = signal<ProgramGoal>('keep');
  protected readonly adjust = signal(true);
  protected readonly habits = signal<HabitsReason>(null);
  protected readonly hasProfile = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Id de la creación: reintentar no duplica el plan */
  private readonly requestId = crypto.randomUUID();

  protected readonly letters = computed(() =>
    weekdayNames(this.i18n.locale(), 'short').map((d) => d.charAt(0)),
  );
  protected readonly goals = computed(() =>
    GOALS.filter((g) => !this.habits() || g !== 'gain_dirty'),
  );
  /** Se pueden ajustar calorías: con perfil, fuera del modo hábitos y con un objetivo de peso */
  protected readonly canAdjust = computed(
    () => this.hasProfile() && !this.habits() && this.goal() !== 'keep',
  );

  async ngOnInit(): Promise<void> {
    try {
      const me = await this.wellness.me();
      this.habits.set(me.habits);
      this.hasProfile.set(!!me.profile);
    } catch {
      // Sin perfil a la vista: el programa se crea sin tocar calorías
    }
  }

  protected choose(p: ProgramId): void {
    this.program.set(p);
    this.error.set(null);
  }

  protected days(p: ProgramId): number[] {
    return PROGRAM_DAYS[p];
  }

  protected text(key: string): string {
    return this.i18n.t(key as 'wellness.training.programs.title');
  }

  protected async create(): Promise<void> {
    const program = this.program();
    if (!program) {
      this.error.set(this.i18n.t('wellness.training.programs.pickOne'));
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.service.applyProgram({
        id: this.requestId,
        program,
        place: this.place(),
        goal: this.goal(),
        adjustCalories: this.canAdjust() && this.adjust(),
      });
      this.toast.show(this.resultMessage(res), { durationMs: 8000 });
      await this.router.navigate(['/bienestar/entrenamiento']);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  private resultMessage(res: ProgramResult): string {
    const parts = [this.i18n.t('wellness.training.programs.created', { name: res.plan.name })];
    const p = res.profile;
    if (p?.applied) {
      parts.push(
        this.i18n.t('wellness.training.programs.caloriesSet', {
          goal: this.i18n.t(`wellness.training.programs.goalWord.${p.goal}`),
          pct: `${p.adjustPct > 0 ? '+' : '−'}${Math.abs(p.adjustPct)}`,
        }),
      );
      if (p.targetCleared) parts.push(this.i18n.t('wellness.training.programs.targetCleared'));
    }
    return parts.join(' ');
  }
}
