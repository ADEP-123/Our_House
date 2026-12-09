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
import { PushService } from '../../../core/push/push.service';
import { ToastService } from '../../../shared/toast.service';
import { ProfileService } from '../../profile/profile.service';
import { LiveSessionService } from '../training/live-session.service';
import type { Weekday } from '../training/training-calc';
import type { HabitsReason } from '../wellness.models';
import { WellnessPractice } from './wellness-practice';

const HOME = '/bienestar';
const TRAINING = '/bienestar/entrenamiento';
const SESSION = '/bienestar/entrenamiento/sesion';
const HISTORY = '/bienestar/entrenamiento/historial';
const NUTRITION = '/bienestar/nutricion';
const ADDER = 'oh-log-add dialog[open]';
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
  private readonly live = inject(LiveSessionService);
  private readonly push = inject(PushService);
  private readonly profiles = inject(ProfileService);
  private readonly toast = inject(ToastService);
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
    this.tutorial.host('wellness-training', HOME, () => this.training());
    this.tutorial.host('wellness-nutrition', HOME, () => this.nutrition());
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

  /** Textos según el modo: hábitos (supervisados), sin números o normal */
  private variant(prefix: string): (key: string) => TranslationKey {
    const suffix = this.habits() !== null ? 'Habits' : this.plain ? 'Plain' : '';
    return (key) => `${prefix}.${key}${suffix}` as TranslationKey;
  }

  private today(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  private newPractice(): WellnessPractice {
    const user = this.auth.user()!;
    const now = new Date();
    const today = this.today();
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

  // ---------- Entrenamiento ----------

  /** Los pasos de la sesión en vivo: si no hay una (al retomar), empieza la rutina de hoy (o la del lunes) */
  private atSession(): () => void {
    return () => {
      this.baseline = { ...(this.data?.counts() ?? {}) };
      const data = this.data;
      if (this.live.session() || !data) {
        if (!this.router.url.startsWith(SESSION)) void this.router.navigateByUrl(SESSION);
        return;
      }
      const today = this.today();
      const weekday = ((new Date(`${today}T12:00:00`).getDay() + 6) % 7 || 7) as Weekday;
      const routine = data.routineOn(weekday) ?? data.routineOn(1)!;
      void this.live
        .startRoutine({ planId: 'practice-plan', routine, factor: 1, date: today, warmup: true })
        .then(() => this.router.navigateByUrl(SESSION));
    };
  }

  /** Si hoy es descanso en el plan de ejemplo, deja elegido el primer día con rutina */
  private pickDay(): void {
    const pick = () => {
      if (document.querySelector('[data-tour="start"]')) return;
      document.querySelector<HTMLElement>('oh-training-page .week .day:not(.rest)')?.click();
    };
    pick();
    setTimeout(pick, 600);
  }

  /** Al terminar: activar el aviso "Hoy toca" en este dispositivo (o ir a Perfil si aquí no se puede) */
  private async enableTrainingPush(): Promise<void> {
    const toProfile = () => {
      this.toast.show(this.i18n.t('tutorial.wellness.training.pushProfile'));
      void this.router.navigateByUrl('/perfil');
    };
    if (!this.push.supported) return toProfile();
    try {
      if (!this.push.subscription()) await this.push.enable();
      if (this.auth.user()?.wellnessPush?.training === false)
        await this.profiles.setSettings({ pushTraining: true });
      this.toast.show(this.i18n.t('tutorial.wellness.training.pushOn'));
    } catch {
      toProfile();
    }
  }

  private training(): TourDefinition {
    const data = this.newPractice();
    const k = (key: string) => `tutorial.wellness.training.${key}` as TranslationKey;
    const variant = this.variant('tutorial.wellness.training');
    const needsPush =
      this.auth.user()?.wellnessPush?.training === false || !this.push.subscription();
    return {
      id: 'wellness-training',
      steps: [
        {
          id: 'welcome',
          title: k('welcome.title'),
          body: k('welcome.body'),
          ensure: this.at(TRAINING),
        },
        {
          id: 'plan',
          target: '[data-tour="plan"]',
          title: k('plan.title'),
          body: k('plan.body'),
          ensure: this.at(TRAINING),
        },
        {
          id: 'week',
          target: '[data-tour="week"]',
          title: k('week.title'),
          body: k('week.body'),
          ensure: this.at(TRAINING),
        },
        {
          id: 'volume',
          target: '[data-tour="volume"]',
          title: k('volume.title'),
          body: k('volume.body'),
          ensure: this.at(TRAINING),
        },
        {
          id: 'start',
          target: '[data-tour="start"]',
          title: k('start.title'),
          body: k('start.body'),
          until: () => this.router.url.startsWith(SESSION),
          ensure: this.at(TRAINING, () => this.pickDay()),
        },
        {
          id: 'exercise',
          target: '[data-tour="exercise"]',
          title: k('exercise.title'),
          body: k('exercise.body'),
          ensure: this.atSession(),
        },
        {
          id: 'set',
          target: '[data-tour="sets"]',
          title: k('set.title'),
          body: k('set.body'),
          until: () => !!this.live.session()?.exercises.some((e) => e.sets.some((x) => x.done)),
          ensure: this.atSession(),
        },
        {
          id: 'rest',
          target: 'oh-rest-timer .bar',
          title: k('rest.title'),
          body: k('rest.body'),
          until: () => !this.live.session()?.restUntil,
          ensure: this.atSession(),
        },
        {
          id: 'finish',
          target: '[data-tour="finish"]',
          title: k('finish.title'),
          body: k('finish.body'),
          until: () => this.happened('session.saved') && this.router.url.startsWith(`${HISTORY}/`),
          ensure: this.atSession(),
        },
        {
          id: 'detail',
          target: 'oh-session-insights',
          title: k('detail.title'),
          body: variant('detail.body'),
          ensure: () => this.at(`${HISTORY}/${data.latestSession()}`)(),
        },
        {
          id: 'history',
          target: '[data-tour="history"]',
          title: k('history.title'),
          body: k('history.body'),
          ensure: this.at(HISTORY),
        },
        {
          id: 'today',
          title: k('today.title'),
          body: k(needsPush ? 'today.bodyOffer' : 'today.body'),
          ensure: this.at(TRAINING),
        },
      ],
      extras: [
        {
          id: 'plan',
          title: k('more.plan.chapter'),
          steps: [
            {
              id: 'routines',
              target: 'oh-plan-edit-page section.routines',
              title: k('more.plan.routines.title'),
              body: k('more.plan.routines.body'),
              ensure: this.at(`${TRAINING}/plan/practice-plan`),
            },
            {
              id: 'days',
              target: 'oh-plan-edit-page section.week',
              title: k('more.plan.days.title'),
              body: k('more.plan.days.body'),
              ensure: this.at(`${TRAINING}/plan/practice-plan`),
            },
            {
              id: 'deload',
              target: 'oh-training-page .deload',
              title: k('more.plan.deload.title'),
              body: k('more.plan.deload.body'),
              ensure: this.at(TRAINING),
            },
          ],
        },
        {
          id: 'programs',
          title: k('more.programs.chapter'),
          steps: [
            {
              id: 'pick',
              target: 'oh-programs-page fieldset.step',
              title: k('more.programs.pick.title'),
              body: variant('more.programs.pick.body'),
              ensure: this.at(`${TRAINING}/programas`),
            },
          ],
        },
        {
          id: 'past',
          title: k('more.past.chapter'),
          steps: [
            {
              id: 'log',
              target: 'oh-session-form-page section.basics',
              title: k('more.past.log.title'),
              body: k('more.past.log.body'),
              ensure: this.at(`${TRAINING}/registrar`),
            },
          ],
        },
      ],
      finalAction: needsPush
        ? { label: k('pushAction'), run: () => void this.enableTrainingPush() }
        : undefined,
    };
  }

  // ---------- Nutrición ----------

  /** Los pasos dentro de la ventana de anotar: si está cerrada (al retomar), la abre en la primera comida */
  private openAdder(): void {
    const open = () => {
      if (!document.querySelector(ADDER))
        document.querySelector<HTMLElement>('[data-tour="add"]')?.click();
    };
    setTimeout(open, 300);
  }

  private nutrition(): TourDefinition {
    this.newPractice();
    const k = (key: string) => `tutorial.wellness.nutrition.${key}` as TranslationKey;
    const variant = this.variant('tutorial.wellness.nutrition');
    return {
      id: 'wellness-nutrition',
      steps: [
        {
          id: 'welcome',
          title: k('welcome.title'),
          body: k('welcome.body'),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'budget',
          target: '[data-tour="budget"]',
          title: variant('budget.title'),
          body: variant('budget.body'),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'add',
          target: '[data-tour="add"]',
          title: k('add.title'),
          body: k('add.body'),
          until: () => !!document.querySelector(ADDER),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'pick',
          target: `${ADDER} oh-ingredient-picker`,
          title: k('pick.title'),
          body: k('pick.body'),
          until: () => this.happened('entry.saved'),
          ensure: this.at(NUTRITION, () => this.openAdder()),
        },
        {
          id: 'ways',
          target: `${ADDER} .modes`,
          title: k('ways.title'),
          body: k('ways.body'),
          ensure: this.at(NUTRITION, () => this.openAdder()),
        },
        {
          id: 'water',
          target: '[data-tour="water"]',
          title: k('water.title'),
          body: k('water.body'),
          until: () => this.happened('water.saved'),
          // La ventana de anotar tapa la pantalla: se cierra al seguir
          ensure: this.at(NUTRITION, () =>
            document.querySelector<HTMLDialogElement>(ADDER)?.close(),
          ),
        },
        {
          id: 'close',
          target: '[data-tour="close-day"]',
          title: k('close.title'),
          body: k('close.body'),
          until: () => this.happened('day.closed'),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'average',
          target: '[data-tour="average"]',
          title: k('average.title'),
          body: variant('average.body'),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'menu',
          target: `oh-nutrition-tabs a[href="${NUTRITION}/menu"]`,
          title: k('menu.title'),
          body: k('menu.body'),
          until: () => this.router.url.startsWith(`${NUTRITION}/menu`),
          ensure: this.at(NUTRITION),
        },
        {
          id: 'week',
          target: 'oh-menu-page li.day.today',
          title: k('week.title'),
          body: k('week.body'),
          ensure: this.at(`${NUTRITION}/menu`),
        },
        {
          id: 'reminders',
          title: k('reminders.title'),
          body: variant('reminders.body'),
          ensure: this.at(NUTRITION),
        },
      ],
      extras: [
        {
          id: 'foods',
          title: k('more.foods.chapter'),
          steps: [
            {
              id: 'find',
              target: 'oh-foods-page label.search',
              title: k('more.foods.find.title'),
              body: k('more.foods.find.body'),
              ensure: this.at(`${NUTRITION}/alimentos`),
            },
          ],
        },
        {
          id: 'recipes',
          title: k('more.recipes.chapter'),
          steps: [
            {
              id: 'new',
              target: 'oh-recipes-page a[href$="/recetas/nueva"]',
              title: k('more.recipes.new.title'),
              body: k('more.recipes.new.body'),
              ensure: this.at(`${NUTRITION}/recetas`),
            },
          ],
        },
        {
          id: 'settings',
          title: k('more.settings.chapter'),
          steps: [
            {
              id: 'meals',
              target: 'oh-nutrition-settings-page fieldset',
              title: k('more.settings.meals.title'),
              body: variant('more.settings.meals.body'),
              ensure: this.at(`${NUTRITION}/ajustes`),
            },
          ],
        },
      ],
    };
  }
}
