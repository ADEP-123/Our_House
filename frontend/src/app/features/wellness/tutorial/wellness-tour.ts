import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n, TranslationKey } from '../../../core/i18n/i18n.service';
import { PracticeMode } from '../../tutorial/practice-mode.service';
import {
  TourDefinition,
  TourStep,
  TutorialId,
  TutorialService,
} from '../../tutorial/tutorial.service';
import type { HabitsReason } from '../wellness.models';
import { WellnessPractice } from './wellness-practice';

const HOME = '/bienestar';
const MEASURE_DIALOG = 'oh-measurement-dialog dialog[open]';
const tab = (path: string) => `oh-wellness-nav a[href="${path}"]`;

/**
 * Tutoriales de Bienestar sobre sus pantallas reales:
 * - la vuelta rápida (para qué sirve cada pestaña, sin práctica);
 * - Mi perfil, con una persona de ejemplo en memoria (WellnessPractice), así nada llega al servidor.
 * Los textos cambian en modo hábitos (supervisados) y en modo sin números.
 */
@Injectable({ providedIn: 'root' })
export class WellnessTour {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);
  private readonly practice = inject(PracticeMode);
  private readonly tutorial = inject(TutorialService);
  /** Modo hábitos de la persona (lo informa Mi perfil al cargar) */
  readonly habits = signal<HabitsReason>(null);
  private data: WellnessPractice | null = null;
  private baseline: Record<string, number> = {};
  private registered = false;

  /** Se registra una vez, desde cualquier pestaña de Bienestar */
  register(): void {
    if (this.registered) return;
    this.registered = true;
    this.tutorial.host('wellness-intro', HOME, () => this.intro());
    this.tutorial.host('wellness-profile', HOME, () => this.profile());
  }

  /** La primera vez en Bienestar, la vuelta rápida; después, el tutorial de la pestaña (si tiene) */
  offer(id: TutorialId | null): void {
    this.register();
    if (this.practice.active()) return;
    if (!this.tutorial.seen('wellness-intro')) this.tutorial.offer('wellness-intro');
    else if (id) this.tutorial.offer(id);
  }

  /** La práctica en memoria del tutorial que corre (o null) */
  get current(): WellnessPractice | null {
    return this.data;
  }

  // ---------- Ayudas de los pasos ----------

  private happened(event: string): boolean {
    return (this.data?.counts()[event] ?? 0) > (this.baseline[event] ?? 0);
  }

  private at(url: string | null, prepare?: () => void): () => void {
    return () => {
      prepare?.();
      this.baseline = { ...(this.data?.counts() ?? {}) };
      if (url && this.router.url.split('?')[0] !== url) void this.router.navigateByUrl(url);
    };
  }

  private get plain(): boolean {
    return !!this.auth.user()?.hideNumbers;
  }

  private newPractice(): WellnessPractice {
    const user = this.auth.user()!;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    this.data = new WellnessPractice({
      id: user.id,
      nickname: user.nickname,
      locale: this.i18n.locale() === 'en' ? 'en' : 'es',
      habits: this.habits(),
      today,
      hour: now.getHours(),
    });
    this.baseline = {};
    this.practice.use(this.data);
    return this.data;
  }

  // ---------- Vuelta rápida ----------

  private intro(): TourDefinition {
    // Sin datos de práctica: solo se miran las pestañas
    this.data = null;
    const step = (id: string, target: string | undefined, key: string): TourStep => ({
      id,
      target,
      title: `tutorial.wellness.intro.${key}.title` as TranslationKey,
      body: `tutorial.wellness.intro.${key}.body` as TranslationKey,
      ensure: this.at(HOME),
    });
    return {
      id: 'wellness-intro',
      steps: [
        step('welcome', undefined, 'welcome'),
        step('profile', tab('/bienestar'), 'profile'),
        step('progress', tab('/bienestar/progreso'), 'progress'),
        step('exercises', tab('/bienestar/ejercicios'), 'exercises'),
        step('training', tab('/bienestar/entrenamiento'), 'training'),
        step('nutrition', tab('/bienestar/nutricion'), 'nutrition'),
        step('help', undefined, 'help'),
      ],
      extras: [],
    };
  }

  // ---------- Mi perfil ----------

  private profile(): TourDefinition {
    this.newPractice();
    const habits = this.habits() !== null;
    const k = (key: string) => `tutorial.wellness.profile.${key}` as TranslationKey;
    const variant = (key: string) => k(habits ? `${key}Habits` : this.plain ? `${key}Plain` : key);
    return {
      id: 'wellness-profile',
      steps: [
        {
          id: 'welcome',
          title: k('welcome.title'),
          body: k('welcome.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'hero',
          target: '[data-tour="hero"]',
          title: k('hero.title'),
          body: variant('hero.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'weigh',
          target: '[data-tour="add-measure"]',
          title: k('weigh.title'),
          body: k('weigh.body'),
          until: () =>
            this.happened('measurement.saved') && !document.querySelector(MEASURE_DIALOG),
          ensure: this.at(HOME),
        },
        {
          id: 'chart',
          target: '[data-tour="chart"]',
          title: k('chart.title'),
          body: variant('chart.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'energy',
          target: '[data-tour="energy"]',
          title: k('energy.title'),
          body: variant('energy.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'body',
          target: '[data-tour="body"]',
          title: k('body.title'),
          body: k('body.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'edit',
          target: '[data-tour="edit-profile"]',
          title: k('edit.title'),
          body: k('edit.body'),
          until: () => this.router.url.startsWith('/bienestar/perfil'),
          ensure: this.at(HOME),
        },
        {
          id: 'goal',
          target: '[data-tour="goal"]',
          title: k('goal.title'),
          body: variant('goal.body'),
          until: () => this.happened('profile.saved'),
          ensure: this.at('/bienestar/perfil'),
        },
        {
          id: 'numbers',
          target: '[data-tour="numbers"]',
          title: k('numbers.title'),
          body: k('numbers.body'),
          ensure: this.at(HOME),
        },
        {
          id: 'progress',
          target: tab('/bienestar/progreso'),
          title: k('progress.title'),
          body: k('progress.body'),
          until: () => this.router.url.startsWith('/bienestar/progreso'),
          ensure: this.at(HOME),
        },
      ],
      extras: [
        {
          id: 'progress',
          title: k('more.progress.chapter'),
          steps: [
            {
              id: 'ranges',
              target: '[data-tour="ranges"]',
              title: k('more.progress.ranges.title'),
              body: k('more.progress.ranges.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'week',
              target: '[data-tour="week"]',
              title: k('more.progress.week.title'),
              body: k('more.progress.week.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'training',
              target: '[data-tour="training"]',
              title: k('more.progress.training.title'),
              body: k('more.progress.training.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'curve',
              target: '[data-tour="curve"]',
              title: k('more.progress.curve.title'),
              body: k('more.progress.curve.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'group',
              target: '[data-tour="group"]',
              title: k('more.progress.group.title'),
              body: k('more.progress.group.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'year',
              target: '[data-tour="year"]',
              title: k('more.progress.year.title'),
              body: k('more.progress.year.body'),
              ensure: this.at('/bienestar/progreso'),
            },
            {
              id: 'export',
              target: '[data-tour="export"]',
              title: k('more.progress.export.title'),
              body: k('more.progress.export.body'),
              ensure: this.at('/bienestar/progreso'),
            },
          ],
        },
        {
          id: 'exercises',
          title: k('more.exercises.chapter'),
          steps: [
            {
              id: 'catalog',
              target: '[data-tour="exercise-filters"]',
              title: k('more.exercises.catalog.title'),
              body: k('more.exercises.catalog.body'),
              ensure: this.at('/bienestar/ejercicios'),
            },
            {
              id: 'library',
              target: '[data-tour="exercise-sources"]',
              title: k('more.exercises.library.title'),
              body: k('more.exercises.library.body'),
              ensure: this.at('/bienestar/ejercicios'),
            },
          ],
        },
        {
          id: 'share',
          title: k('more.share.chapter'),
          steps: [
            {
              id: 'privacy',
              target: '[data-tour="privacy"]',
              title: k('more.share.privacy.title'),
              body: k('more.share.privacy.body'),
              ensure: this.at('/bienestar/perfil'),
            },
            {
              id: 'reminder',
              target: '[data-tour="reminder"]',
              title: k('more.share.reminder.title'),
              body: k('more.share.reminder.body'),
              ensure: this.at('/bienestar/perfil'),
            },
          ],
        },
      ],
    };
  }
}
