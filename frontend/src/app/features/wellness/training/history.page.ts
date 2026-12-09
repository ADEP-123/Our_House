import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { hideNumbers } from '../numbers-mode';
import { defaultUnits, formatNumber, weightIn, weightUnit } from '../units';
import type { Units } from '../wellness.models';
import { WellnessService } from '../wellness.service';
import { durationMin } from './session-logic';
import { SessionSummary, SessionsService } from './sessions.service';
import { WellnessPracticeBannerComponent } from '../tutorial/wellness-practice-banner.component';

interface Month {
  key: string;
  label: string;
  sessions: SessionSummary[];
}

/**
 * Historial de entrenamientos (últimos 90 días), por mes. Las guardadas sin conexión aparecen "por enviar".
 * /bienestar/entrenamiento/historial
 */
@Component({
  selector: 'oh-history-page',
  imports: [RouterLink, TPipe, WellnessPracticeBannerComponent],
  template: `
    <a class="back" routerLink="/bienestar/entrenamiento">← {{ 'wellness.training.back' | t }}</a>
    <div class="page">
      <oh-wellness-practice-banner />
      <header class="head">
        <h1>{{ 'wellness.training.history.title' | t }}</h1>
        <a class="oh-btn oh-btn--tonal" routerLink="/bienestar/entrenamiento/registrar">
          {{ 'wellness.training.history.logPast' | t }}
        </a>
      </header>

      @if (loading()) {
        <p class="oh-muted" role="status">{{ 'common.loading' | t }}</p>
      } @else if (error(); as e) {
        <p class="oh-alert is-error" role="alert">{{ e }}</p>
      } @else if (!months().length) {
        <p class="oh-muted">{{ 'wellness.training.history.empty' | t }}</p>
      } @else {
        @for (m of months(); track m.key; let first = $first) {
          <section aria-labelledby="m-{{ m.key }}" [attr.data-tour]="first ? 'history' : null">
            <h2 id="m-{{ m.key }}">{{ m.label }}</h2>
            <ul class="list">
              @for (s of m.sessions; track s.id) {
                <li>
                  <a class="item" [routerLink]="['/bienestar/entrenamiento/historial', s.id]">
                    <span class="date">
                      <strong>{{ day(s.date) }}</strong>
                      <small>{{ weekday(s.date) }}</small>
                    </span>
                    <span class="text">
                      <strong>{{ s.routineName || ('wellness.training.session.free' | t) }}</strong>
                      <small>{{ line(s) }}</small>
                    </span>
                    <span class="tags">
                      @if (s.pending) {
                        <i class="tag pending">{{ 'wellness.training.history.pending' | t }}</i>
                      }
                      @if (s.status === 'partial') {
                        <i class="tag partial">{{ 'wellness.training.history.partial' | t }}</i>
                      }
                      @if (s.loggedLater) {
                        <i class="tag">{{ 'wellness.training.history.later' | t }}</i>
                      }
                    </span>
                  </a>
                </li>
              }
            </ul>
          </section>
        }
      }
    </div>
  `,
  styleUrl: './history.page.scss',
})
export class HistoryPage implements OnInit {
  private readonly sessions = inject(SessionsService);
  private readonly wellness = inject(WellnessService);
  private readonly i18n = inject(I18n);
  /** Modo sin números: sin las calorías de la sesión */
  private readonly plain = hideNumbers();

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly list = signal<SessionSummary[]>([]);
  private readonly units = signal<Units>(defaultUnits(this.i18n.locale()));

  protected readonly months = computed<Month[]>(() => {
    const out: Month[] = [];
    const fmt = new Intl.DateTimeFormat(this.i18n.locale(), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    for (const s of this.list()) {
      const key = s.date.slice(0, 7);
      let m = out.find((x) => x.key === key);
      if (!m) {
        const label = fmt.format(new Date(`${key}-15T12:00:00Z`));
        m = { key, label: label.charAt(0).toUpperCase() + label.slice(1), sessions: [] };
        out.push(m);
      }
      m.sessions.push(s);
    }
    return out;
  });

  async ngOnInit(): Promise<void> {
    try {
      const [view, me] = await Promise.all([
        this.sessions.list(),
        this.wellness.me().catch(() => null),
      ]);
      if (me?.profile) this.units.set(me.profile.units);
      this.list.set(view.sessions);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.loading.set(false);
    }
  }

  protected day(date: string): string {
    return String(Number(date.slice(8, 10)));
  }

  protected weekday(date: string): string {
    return new Date(`${date}T12:00:00Z`).toLocaleDateString(this.i18n.locale(), {
      weekday: 'short',
      timeZone: 'UTC',
    });
  }

  protected line(s: SessionSummary): string {
    const parts = [
      this.i18n.t('wellness.training.session.progress', { done: s.setsDone, total: s.setsTotal }),
    ];
    if (s.volumeKg) {
      parts.push(
        `${formatNumber(weightIn(s.volumeKg, this.units()), this.i18n.locale(), 0)} ${weightUnit(this.units())}`,
      );
    }
    if (s.cardioMinutes)
      parts.push(this.i18n.t('wellness.training.cardioMinutes', { n: s.cardioMinutes }));
    const min = durationMin(s);
    if (min) parts.push(this.i18n.t('wellness.training.history.duration', { n: min }));
    if (s.kcal && !this.plain()) parts.push(this.i18n.t('wellness.training.history.kcal', { n: s.kcal }));
    return parts.join(' · ');
  }
}
