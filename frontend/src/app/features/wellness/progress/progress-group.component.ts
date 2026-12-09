import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n, TranslationKey } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { AvatarComponent } from '../../../shared/avatar.component';
import { ConfirmService } from '../../../shared/confirm.service';
import { openModal } from '../../../shared/modal';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import { FamiliesService } from '../../families/families.service';
import { hideNumbers } from '../numbers-mode';
import { formatWeightDelta } from '../units';
import type { Units } from '../wellness.models';
import { shiftIso } from '../wellness-logic';
import {
  CHALLENGE_METRICS,
  Challenge,
  ChallengeInput,
  ChallengeList,
  ChallengeMetric,
  GroupRow,
  ProgressRange,
  ProgressService,
} from './progress.service';

const blank = (today: string): ChallengeInput => ({
  title: '',
  metric: 'training_days',
  target: 20,
  startsOn: today,
  endsOn: shiftIso(today, 27),
});

/**
 * Tu grupo en Progreso: la tabla de quienes me comparten su progreso (racha, cumplimiento, días y hacia dónde va
 * el peso; el cambio solo si comparten sus cifras) y los retos del grupo activo. Los líderes crean, cambian y
 * borran retos; cada quien puede salirse o volver a unirse.
 */
@Component({
  selector: 'oh-progress-group',
  imports: [RouterLink, TPipe, AvatarComponent],
  templateUrl: './progress-group.component.html',
  styleUrls: ['./progress-group.component.scss', '../nutrition/menu-dish.scss'],
})
export class ProgressGroupComponent {
  readonly range = input.required<ProgressRange>();
  readonly units = input.required<Units>();

  private readonly service = inject(ProgressService);
  private readonly confirm = inject(ConfirmService);
  private readonly practice = inject(PracticeMode);
  protected readonly i18n = inject(I18n);
  protected readonly families = inject(FamiliesService);
  protected readonly family = this.families.active;
  protected readonly plain = hideNumbers();
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('challengeDialog');

  protected readonly metrics = CHALLENGE_METRICS;
  protected readonly people = signal<GroupRow[] | null>(null);
  protected readonly list = signal<ChallengeList | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly form = signal<ChallengeInput>(blank('2000-01-01'));
  protected readonly editing = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);

  constructor() {
    if (this.families.families() === null) void this.families.load().catch(() => undefined);
    // También al entrar o salir de la práctica del tutorial
    effect(() => {
      const r = this.range();
      this.practice.revision();
      untracked(() => void this.loadPeople(r));
    });
    effect(() => {
      const f = this.family();
      this.practice.revision();
      untracked(() => (f ? void this.loadChallenges(f.id) : this.list.set(null)));
    });
  }

  private async loadPeople(range: ProgressRange): Promise<void> {
    try {
      this.people.set((await this.service.group(range)).people);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  private async loadChallenges(familyId: string): Promise<void> {
    try {
      this.list.set(await this.service.challenges(familyId));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  // ---------- Textos ----------

  protected metricLabel(m: ChallengeMetric): string {
    return this.i18n.t(`wellness.challenges.metrics.${m}` as TranslationKey);
  }

  protected amount(m: ChallengeMetric, n: number): string {
    return this.i18n.t(`wellness.challenges.units.${m}` as TranslationKey, { n: this.num(n) });
  }

  protected weight(r: GroupRow): string {
    const dir = this.i18n.t(`wellness.dash.dir.${r.direction}` as TranslationKey);
    if (r.weightChange === null || this.plain()) return dir;
    return `${dir} (${formatWeightDelta(r.weightChange, this.units(), this.i18n.locale())})`;
  }

  protected status(c: Challenge): string {
    if (c.done) return this.i18n.t('wellness.challenges.status.done');
    return this.i18n.t(`wellness.challenges.status.${c.status}` as TranslationKey);
  }

  protected dates(c: ChallengeInput): string {
    const f = (iso: string) =>
      new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
        day: 'numeric',
        month: 'short',
      });
    return `${f(c.startsOn)} – ${f(c.endsOn)}`;
  }

  protected pct(c: Challenge): number {
    return Math.min(100, (c.total / c.target) * 100);
  }

  protected num(n: number): string {
    return new Intl.NumberFormat(this.i18n.locale()).format(n);
  }

  // ---------- Participar ----------

  protected async join(c: Challenge, joined: boolean): Promise<void> {
    const f = this.family();
    if (!f) return;
    this.busy.set(true);
    try {
      this.list.set(await this.service.join(f.id, c.id, joined));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  // ---------- Crear, cambiar y borrar (líderes) ----------

  protected open(c: Challenge | null): void {
    const today = this.list()?.today ?? new Date().toISOString().slice(0, 10);
    this.editing.set(c?.id ?? null);
    this.form.set(
      c
        ? {
            title: c.title,
            metric: c.metric,
            target: c.target,
            startsOn: c.startsOn,
            endsOn: c.endsOn,
          }
        : blank(today),
    );
    this.formError.set(null);
    const d = this.dialog()?.nativeElement;
    if (d) openModal(d);
  }

  protected close(): void {
    this.dialog()?.nativeElement.close();
  }

  protected set(patch: Partial<ChallengeInput>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }

  /** Atajos de fechas: esta semana (lunes a domingo), este mes o las próximas 4 semanas */
  protected shortcut(kind: 'week' | 'month' | 'four'): void {
    const today = this.list()?.today ?? this.form().startsOn;
    const d = new Date(`${today}T12:00:00Z`);
    if (kind === 'week') {
      const monday = shiftIso(today, -((d.getUTCDay() + 6) % 7));
      this.set({ startsOn: monday, endsOn: shiftIso(monday, 6) });
    } else if (kind === 'month') {
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
        .toISOString()
        .slice(0, 10);
      this.set({ startsOn: `${today.slice(0, 7)}-01`, endsOn: last });
    } else this.set({ startsOn: today, endsOn: shiftIso(today, 27) });
  }

  protected readonly canSave = computed(
    () => this.form().title.trim().length > 0 && this.form().target > 0,
  );

  protected async save(): Promise<void> {
    const f = this.family();
    if (!f || !this.canSave()) return;
    this.busy.set(true);
    try {
      const id = this.editing() ?? crypto.randomUUID();
      this.list.set(
        await this.service.saveChallenge(f.id, id, {
          ...this.form(),
          title: this.form().title.trim(),
        }),
      );
      this.close();
    } catch (err) {
      const e = toApiError(err);
      const field = Object.values(e.fields)[0];
      this.formError.set(this.i18n.error(field ?? e.code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(c: Challenge): Promise<void> {
    const f = this.family();
    if (!f) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.challenges.deleteTitle', { title: c.title }),
      message: this.i18n.t('wellness.challenges.deleteBody'),
      confirmLabel: this.i18n.t('wellness.challenges.delete'),
      cancelLabel: this.i18n.t('wellness.measure.cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      this.list.set(await this.service.removeChallenge(f.id, c.id));
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }
}
