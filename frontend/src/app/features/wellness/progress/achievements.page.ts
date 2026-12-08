import { NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api-error';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { WellnessNavComponent } from '../wellness-nav.component';
import { achievementText } from './progress-logic';
import { Achievement, ProgressService } from './progress.service';

/** Logros: los míos con su fecha y los recientes de quienes me comparten su progreso. /bienestar/progreso/logros */
@Component({
  selector: 'oh-achievements-page',
  imports: [NgTemplateOutlet, RouterLink, TPipe, WellnessNavComponent],
  template: `
    <div class="page">
      <header class="head">
        <h1>{{ 'wellness.title' | t }}</h1>
        <oh-wellness-nav />
      </header>
      <p>
        <a routerLink="/bienestar/progreso">← {{ 'wellness.achievements.back' | t }}</a>
      </p>
      <h2>{{ 'wellness.achievements.title' | t }}</h2>

      @if (error(); as e) {
        <p class="oh-alert is-error" role="alert">{{ e }}</p>
      }
      @if (data(); as d) {
        <section class="oh-panel" aria-labelledby="mine-title">
          <h3 id="mine-title">{{ 'wellness.achievements.mine' | t }}</h3>
          <ul class="list">
            @for (a of d.mine; track a.key) {
              <ng-container *ngTemplateOutlet="item; context: { $implicit: a }" />
            } @empty {
              <li class="oh-muted">{{ 'wellness.achievements.empty' | t }}</li>
            }
          </ul>
        </section>
        <section class="oh-panel" aria-labelledby="group-title">
          <h3 id="group-title">{{ 'wellness.achievements.group' | t }}</h3>
          <ul class="list">
            @for (a of d.group; track a.person!.id + a.key) {
              <ng-container *ngTemplateOutlet="item; context: { $implicit: a }" />
            } @empty {
              <li class="oh-muted">{{ 'wellness.achievements.groupEmpty' | t }}</li>
            }
          </ul>
        </section>
      } @else if (!error()) {
        <p class="oh-muted" role="status">{{ 'common.loading' | t }}</p>
      }
    </div>

    <ng-template #item let-a>
      <li>
        <span class="icon" aria-hidden="true">{{ text(a).icon }}</span>
        <span class="what">
          @if (a.data.sessionId && !a.person) {
            <a [routerLink]="['/bienestar/entrenamiento/historial', a.data.sessionId]">{{
              text(a).text
            }}</a>
          } @else {
            {{ text(a).text }}
          }
        </span>
        <small class="oh-muted">{{ date(a.date) }}</small>
      </li>
    </ng-template>
  `,
  styles: `
    .page {
      display: grid;
      gap: 16px;
      max-width: 720px;
    }
    h2 {
      margin: 0;
      font-size: 1.25rem;
    }
    h3 {
      margin: 0 0 4px;
      font-size: 1rem;
    }
    .oh-panel {
      padding: 20px;
    }
    .list {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: 32px 1fr auto;
      align-items: center;
      gap: 10px;
      padding: 10px 0;
    }
    li + li {
      border-top: 1px solid var(--oh-border);
    }
    .icon {
      font-size: 1.375rem;
      text-align: center;
    }
  `,
})
export class AchievementsPage implements OnInit {
  private readonly service = inject(ProgressService);
  private readonly i18n = inject(I18n);
  protected readonly data = signal<{ mine: Achievement[]; group: Achievement[] } | null>(null);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.data.set(await this.service.achievements());
      // Al verlos aquí ya no salen en la tarjeta de Progreso
      if (this.data()!.mine.some((a) => !a.seen)) void this.service.seen().catch(() => undefined);
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    }
  }

  protected text(a: Achievement) {
    return achievementText(a, (k, p) => this.i18n.t(k as never, p), this.i18n.locale());
  }

  protected date(iso: string): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
