import { Component, OnInit, inject, output, signal } from '@angular/core';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/toast.service';
import { ExerciseIndexService } from './exercise-index.service';
import { WEEKDAYS, type PlanItem, type PlanRoutine } from './training-calc';
import { repsText, weekdayNames } from './training-format';
import { SharedPlan, TrainingService } from './training.service';

/** Planes que comparten las personas de mis grupos: ver sus rutinas y copiarlos a mis planes */
@Component({
  selector: 'oh-shared-plans',
  imports: [TPipe],
  template: `
    @if (plans().length) {
      <section class="shared" aria-labelledby="shared-title">
        <h2 id="shared-title">{{ 'wellness.training.shared.title' | t }}</h2>
        <p class="oh-muted intro">{{ 'wellness.training.shared.intro' | t }}</p>
        @for (p of plans(); track p.id) {
          <article class="oh-panel plan">
            <div class="top">
              <div>
                <strong>{{ p.name }}</strong>
                <p class="oh-muted">
                  {{ 'wellness.training.shared.by' | t: { name: p.owner.nickname } }} ·
                  {{ 'wellness.training.daysPerWeek' | t: { n: trainingDays(p) } }}
                </p>
              </div>
              <div class="actions">
                <button
                  type="button"
                  class="oh-btn oh-btn--text"
                  [attr.aria-expanded]="open() === p.id"
                  (click)="open.set(open() === p.id ? null : p.id)"
                >
                  {{
                    (open() === p.id
                      ? 'wellness.training.shared.hide'
                      : 'wellness.training.shared.show'
                    ) | t
                  }}
                </button>
                <button
                  type="button"
                  class="oh-btn oh-btn--tonal"
                  [disabled]="busy()"
                  (click)="copy(p)"
                >
                  {{ 'wellness.training.shared.copy' | t }}
                </button>
              </div>
            </div>
            @if (open() === p.id) {
              <div class="routines">
                @for (r of p.routines; track r.id) {
                  <div>
                    <h3>
                      {{ r.name }} <small class="oh-muted">{{ daysOf(p, r) }}</small>
                    </h3>
                    <ul>
                      @for (i of r.items; track i.id) {
                        <li>{{ line(i) }}</li>
                      }
                    </ul>
                  </div>
                }
              </div>
            }
          </article>
        }
      </section>
    }
  `,
  styles: `
    .shared {
      display: grid;
      gap: 10px;
    }
    h2 {
      font-size: 1.125rem;
    }
    .intro {
      font-size: 0.875rem;
    }
    .plan {
      display: grid;
      gap: 12px;
      padding: 16px 18px;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 16px;
    }
    .top p {
      font-size: 0.875rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .routines {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
    }
    h3 {
      font-size: 0.9375rem;
    }
    small {
      font-weight: 400;
    }
    ul {
      margin: 4px 0 0;
      padding-left: 1.1em;
      font-size: 0.875rem;
    }
  `,
})
export class SharedPlansComponent implements OnInit {
  readonly copied = output();

  private readonly service = inject(TrainingService);
  private readonly index = inject(ExerciseIndexService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);

  protected readonly plans = signal<SharedPlan[]>([]);
  protected readonly open = signal<string | null>(null);
  protected readonly busy = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.plans.set(await this.service.shared());
    } catch {
      // Sin la lista del grupo, el resto de la pantalla sigue
    }
  }

  protected trainingDays(p: SharedPlan): number {
    return WEEKDAYS.filter((d) => p.days[d]).length;
  }

  protected daysOf(p: SharedPlan, r: PlanRoutine): string {
    const short = weekdayNames(this.i18n.locale(), 'short');
    return WEEKDAYS.filter((d) => p.days[d] === r.id)
      .map((d) => short[d - 1])
      .join(', ');
  }

  protected line(i: PlanItem): string {
    const e = this.index.find(i.source, i.exerciseId);
    const name = e ? e.name[this.i18n.locale()] : this.i18n.t('wellness.training.edit.deleted');
    return i.kind === 'cardio'
      ? `${name}: ${i.minutes} min`
      : `${name}: ${i.sets} × ${repsText(i)}`;
  }

  protected async copy(p: SharedPlan): Promise<void> {
    this.busy.set(true);
    try {
      const res = await this.service.copy(p.id);
      const msg = [this.i18n.t('wellness.training.shared.copied', { name: res.plan.name })];
      if (res.skipped)
        msg.push(
          this.i18n.t('wellness.training.shared.skipped', {
            n: res.skipped,
            name: p.owner.nickname,
          }),
        );
      this.toast.show(msg.join(' '), { durationMs: 8000 });
      this.copied.emit();
    } catch (err) {
      this.toast.show(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }
}
