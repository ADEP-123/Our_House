import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toApiError } from '../../core/api/api-error';
import { AuthService, ReminderDefaults, UserNotifications, UserPush, UserWellnessPush } from '../../core/auth/auth.service';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { PushDevice, PushService } from '../../core/push/push.service';
import { ProfileService, PushSetting } from './profile.service';

const OPTIONS: { key: keyof UserNotifications; label: TranslationKey; hint: TranslationKey }[] = [
  { key: 'newLists', label: 'profile.notifications.newLists', hint: 'profile.notifications.newListsHint' },
  { key: 'assignments', label: 'profile.notifications.assignments', hint: 'profile.notifications.assignmentsHint' },
  { key: 'reminders', label: 'profile.notifications.reminders', hint: 'profile.notifications.remindersHint' },
  { key: 'secretViews', label: 'profile.notifications.secretViews', hint: 'profile.notifications.secretViewsHint' },
  { key: 'finance', label: 'profile.notifications.finance', hint: 'profile.notifications.financeHint' },
  { key: 'scheduled', label: 'profile.notifications.scheduled', hint: 'profile.notifications.scheduledHint' },
];

type WellnessKey = Exclude<keyof UserWellnessPush, 'trainingHour'>;

/** Avisos de Bienestar: solo por push */
const WELLNESS: { key: WellnessKey; label: TranslationKey; hint: TranslationKey }[] = [
  { key: 'training', label: 'profile.wellnessPush.training', hint: 'profile.wellnessPush.trainingHint' },
  { key: 'weigh', label: 'profile.wellnessPush.weigh', hint: 'profile.wellnessPush.weighHint' },
  { key: 'water', label: 'profile.wellnessPush.water', hint: 'profile.wellnessPush.waterHint' },
  { key: 'meals', label: 'profile.wellnessPush.meals', hint: 'profile.wellnessPush.mealsHint' },
  { key: 'protein', label: 'profile.wellnessPush.protein', hint: 'profile.wellnessPush.proteinHint' },
  { key: 'familyMeals', label: 'profile.wellnessPush.familyMeals', hint: 'profile.wellnessPush.familyMealsHint' },
  { key: 'weekSummary', label: 'profile.wellnessPush.weekSummary', hint: 'profile.wellnessPush.weekSummaryHint' },
  { key: 'celebrations', label: 'profile.wellnessPush.celebrations', hint: 'profile.wellnessPush.celebrationsHint' },
  { key: 'groupCelebrations', label: 'profile.wellnessPush.groupCelebrations', hint: 'profile.wellnessPush.groupCelebrationsHint' },
];

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Qué avisos quiere recibir cada persona, por correo y por push (si el servidor tiene push). Cada interruptor se
 * guarda al cambiarlo. Con push: activar este dispositivo, la lista de dispositivos, una prueba y horas de silencio.
 */
@Component({
  selector: 'oh-profile-notifications',
  imports: [TPipe],
  styleUrls: ['./profile-section.scss', './profile-notifications.scss'],
  host: { id: 'notificaciones' },
  template: `
    <h2>{{ 'profile.notifications.title' | t }}</h2>
    <div class="section-body">
      <p class="oh-muted">{{ (pushOn() ? 'profile.notifications.bodyPush' : 'profile.notifications.body') | t }}</p>

      @if (pushOn()) {
        <div class="device">
          <h3>{{ 'profile.push.thisDevice' | t }}</h3>
          @if (!push.supported) {
            @if (push.needsInstall) {
              <p>{{ 'profile.push.iosTitle' | t }}</p>
              <ol class="steps">
                <li>{{ 'profile.push.iosStep1' | t }}</li>
                <li>{{ 'profile.push.iosStep2' | t }}</li>
                <li>{{ 'profile.push.iosStep3' | t }}</li>
              </ol>
            } @else {
              <p class="oh-muted">{{ 'profile.push.unsupported' | t }}</p>
            }
          } @else if (push.permission() === 'denied') {
            <p class="oh-alert is-error">{{ 'profile.push.denied' | t }}</p>
          } @else if (push.thisDevice(); as d) {
            <p class="on">✓ {{ 'profile.push.enabledHere' | t: { label: d.label } }}</p>
            <div class="actions">
              <button type="button" class="oh-btn oh-btn--tonal" [disabled]="busy() === 'test'" (click)="test()">
                {{ 'profile.push.test' | t }}
              </button>
              <button type="button" class="oh-btn oh-btn--text" [disabled]="busy() === d.id" (click)="remove(d)">
                {{ 'profile.push.disableHere' | t }}
              </button>
            </div>
          } @else {
            <p class="oh-muted">{{ 'profile.push.enableBody' | t }}</p>
            <div class="actions">
              <button type="button" class="oh-btn oh-btn--filled" [disabled]="busy() === 'enable'" (click)="enable()">
                {{ 'profile.push.enable' | t }}
              </button>
            </div>
          }
          @if (otherDevices().length) {
            <h3>{{ 'profile.push.otherDevices' | t }}</h3>
            <ul class="devices">
              @for (d of otherDevices(); track d.id) {
                <li>
                  <span>
                    <strong>{{ d.label }}</strong>
                    <small>{{ 'profile.push.since' | t: { date: dateLabel(d.createdAt) } }}</small>
                  </span>
                  <button
                    type="button"
                    class="oh-btn oh-btn--text"
                    [disabled]="busy() === d.id"
                    [attr.aria-label]="'profile.push.remove' | t: { label: d.label }"
                    (click)="remove(d)"
                  >
                    {{ 'profile.push.removeShort' | t }}
                  </button>
                </li>
              }
            </ul>
          }
        </div>
      }

      <table class="channels">
        <thead>
          <tr>
            <th scope="col"><span class="oh-sr-only">{{ 'profile.push.notice' | t }}</span></th>
            <th scope="col">{{ 'profile.push.email' | t }}</th>
            @if (pushOn()) {
              <th scope="col">{{ 'profile.push.push' | t }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (option of options; track option.key) {
            <tr>
              <th scope="row">
                <strong>{{ option.label | t }}</strong>
                <small>{{ option.hint | t }}</small>
              </th>
              <td>
                <input
                  type="checkbox"
                  role="switch"
                  [attr.aria-label]="('profile.push.email' | t) + ': ' + (option.label | t)"
                  [checked]="settings()[option.key]"
                  [disabled]="busy() === option.key"
                  (change)="save(option.key, $any($event.target).checked)"
                />
              </td>
              @if (pushOn()) {
                <td>
                  <input
                    type="checkbox"
                    role="switch"
                    [attr.aria-label]="('profile.push.push' | t) + ': ' + (option.label | t)"
                    [checked]="pushSettings()[option.key]"
                    [disabled]="busy() === pushKey(option.key)"
                    (change)="save(pushKey(option.key), $any($event.target).checked)"
                  />
                </td>
              }
            </tr>
          }
        </tbody>
      </table>

      @if (pushOn()) {
        <table class="channels">
          <caption>{{ 'profile.wellnessPush.title' | t }}</caption>
          <thead>
            <tr>
              <th scope="col"><span class="oh-sr-only">{{ 'profile.push.notice' | t }}</span></th>
              <th scope="col">{{ 'profile.push.push' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (option of wellness; track option.key) {
              <tr>
                <th scope="row">
                  <strong>{{ option.label | t }}</strong>
                  <small>{{ option.hint | t }}</small>
                  @if (option.key === 'training' && wellnessSettings().training) {
                    <label class="inline-hour">
                      <span>{{ 'profile.wellnessPush.trainingHour' | t }}</span>
                      <select class="oh-input" (change)="saveHour($event)">
                        @for (h of hours; track h) {
                          <option [value]="h" [selected]="h === wellnessSettings().trainingHour">{{ hourLabel(h) }}</option>
                        }
                      </select>
                    </label>
                  }
                </th>
                <td>
                  <input
                    type="checkbox"
                    role="switch"
                    [attr.aria-label]="('profile.push.push' | t) + ': ' + (option.label | t)"
                    [checked]="wellnessSettings()[option.key]"
                    [disabled]="busy() === pushKey(option.key)"
                    (change)="save(pushKey(option.key), $any($event.target).checked)"
                  />
                </td>
              </tr>
            }
          </tbody>
        </table>

        <div class="quiet">
          <h3>{{ 'profile.push.quietTitle' | t }}</h3>
          <div class="fields">
            <div class="oh-field">
              <label for="quiet-start">{{ 'profile.push.quietFrom' | t }}</label>
              <select id="quiet-start" class="oh-input" (change)="saveQuiet('quietStart', $event)">
                @for (h of hours; track h) {
                  <option [value]="h" [selected]="h === pushSettings().quietStart">{{ hourLabel(h) }}</option>
                }
              </select>
            </div>
            <div class="oh-field">
              <label for="quiet-end">{{ 'profile.push.quietTo' | t }}</label>
              <select id="quiet-end" class="oh-input" (change)="saveQuiet('quietEnd', $event)">
                @for (h of hours; track h) {
                  <option [value]="h" [selected]="h === pushSettings().quietEnd">{{ hourLabel(h) }}</option>
                }
              </select>
            </div>
          </div>
          <p class="oh-hint">
            @if (pushSettings().quietStart === pushSettings().quietEnd) {
              {{ 'profile.push.quietNone' | t }}
            } @else {
              {{ 'profile.push.quietHint' | t: { from: hourLabel(pushSettings().quietStart), to: hourLabel(pushSettings().quietEnd) } }}
            }
          </p>
        </div>
      }

      @if (settings().reminders || pushSettings().reminders) {
        <!-- Valores por defecto de los recordatorios; cada tarea puede cambiarlos -->
        <form class="reminders" (submit)="$event.preventDefault(); saveReminders()">
          <p class="oh-muted">{{ 'profile.notifications.remindersBody' | t }}</p>
          <div class="fields">
            <div class="oh-field">
              <label for="reminder-start">{{ 'profile.notifications.startDays' | t }}</label>
              <input id="reminder-start" class="oh-input" type="number" min="0" max="60" [value]="draft().startDays" (input)="setDraft('startDays', $event)" />
            </div>
            <div class="oh-field">
              <label for="reminder-every">{{ 'profile.notifications.everyDays' | t }}</label>
              <input id="reminder-every" class="oh-input" type="number" min="1" max="30" [value]="draft().everyDays" (input)="setDraft('everyDays', $event)" />
            </div>
            <div class="oh-field">
              <label for="reminder-hour">{{ 'profile.notifications.hour' | t }}</label>
              <select id="reminder-hour" class="oh-input" [value]="draft().hour" (change)="setDraft('hour', $event)">
                @for (h of hours; track h) {
                  <option [value]="h" [selected]="h === draft().hour">{{ hourLabel(h) }}</option>
                }
              </select>
            </div>
          </div>
          <p class="oh-hint">{{ 'profile.notifications.remindersExample' | t: example() }}</p>
          <div class="actions">
            <button type="submit" class="oh-btn oh-btn--filled" [disabled]="!draftValid() || !draftChanged() || busy() === 'reminderDefaults'">
              {{ 'profile.notifications.saveReminders' | t }}
            </button>
          </div>
        </form>
      }

      @if (message(); as msg) {
        <p class="oh-alert" [class.is-error]="msg.error" [class.is-success]="!msg.error" role="status">{{ msg.text }}</p>
      }
    </div>
  `,
})
export class ProfileNotificationsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  protected readonly push = inject(PushService);
  private readonly profile = inject(ProfileService);
  private readonly i18n = inject(I18n);

  protected readonly options = OPTIONS;
  protected readonly wellness = WELLNESS;
  protected readonly hours = HOURS;
  // Una sesión guardada antes de esta versión no trae preferencias: por defecto todo activado
  protected readonly settings = computed<UserNotifications>(() => ({
    newLists: true,
    assignments: true,
    reminders: true,
    secretViews: true,
    finance: true,
    scheduled: true,
    ...this.auth.user()?.notifications,
  }));
  protected readonly pushSettings = computed<UserPush>(() => ({
    newLists: true,
    assignments: true,
    reminders: true,
    secretViews: true,
    finance: true,
    scheduled: true,
    quietStart: 22,
    quietEnd: 7,
    ...this.auth.user()?.push,
  }));
  protected readonly wellnessSettings = computed<UserWellnessPush>(() => ({
    training: true,
    weigh: true,
    water: true,
    meals: true,
    protein: true,
    familyMeals: true,
    weekSummary: true,
    celebrations: true,
    groupCelebrations: true,
    trainingHour: 7,
    ...this.auth.user()?.wellnessPush,
  }));
  /** El servidor tiene push configurado */
  protected readonly pushOn = computed(() => !!this.push.config()?.enabled);
  protected readonly otherDevices = computed(() => {
    const here = this.push.thisDevice()?.id;
    return this.push.devices().filter((d) => d.id !== here);
  });
  private readonly saved = computed<ReminderDefaults>(() => ({ hour: 8, startDays: 3, everyDays: 1, ...this.auth.user()?.reminders }));
  /** Lo que se está editando de los recordatorios (se guarda con el botón) */
  private readonly edits = signal<Partial<ReminderDefaults>>({});
  protected readonly draft = computed<ReminderDefaults>(() => ({ ...this.saved(), ...this.edits() }));
  protected readonly draftValid = computed(() => {
    const d = this.draft();
    return Number.isInteger(d.startDays) && d.startDays >= 0 && d.startDays <= 60 && Number.isInteger(d.everyDays) && d.everyDays >= 1 && d.everyDays <= 30;
  });
  protected readonly draftChanged = computed(() => {
    const d = this.draft();
    const s = this.saved();
    return d.hour !== s.hour || d.startDays !== s.startDays || d.everyDays !== s.everyDays;
  });
  protected readonly example = computed(() => {
    const d = this.draft();
    return { start: d.startDays, every: d.everyDays, hour: this.hourLabel(d.hour) };
  });
  protected readonly busy = signal<string | null>(null);
  protected readonly message = signal<{ text: string; error: boolean } | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      await this.push.loadConfig();
      if (this.pushOn()) await this.push.loadDevices();
    } catch {
      // Sin conexión o sin push: se muestran solo los correos
    }
  }

  protected pushKey(key: keyof UserNotifications | WellnessKey): PushSetting {
    return `push${key[0]!.toUpperCase()}${key.slice(1)}` as PushSetting;
  }

  protected dateLabel(iso: string): string {
    return new Date(iso).toLocaleDateString(this.i18n.locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  private async run(key: string, op: () => Promise<unknown>, ok?: string): Promise<void> {
    this.busy.set(key);
    this.message.set(null);
    try {
      await op();
      if (ok) this.message.set({ text: ok, error: false });
    } catch (err) {
      this.message.set({ text: this.i18n.error(toApiError(err).code), error: true });
    } finally {
      this.busy.set(null);
    }
  }

  protected async enable(): Promise<void> {
    this.busy.set('enable');
    this.message.set(null);
    try {
      await this.push.enable();
      this.message.set({ text: this.i18n.t('profile.push.enabled'), error: false });
    } catch (err) {
      // El navegador rechazó el permiso o no pudo suscribirse
      this.message.set({
        text:
          this.push.permission() === 'denied'
            ? this.i18n.t('profile.push.denied')
            : err instanceof Error && !('status' in err)
              ? this.i18n.t('profile.push.failed')
              : this.i18n.error(toApiError(err).code),
        error: true,
      });
    } finally {
      this.busy.set(null);
    }
  }

  protected remove(d: PushDevice): Promise<void> {
    return this.run(d.id, () => this.push.remove(d), this.i18n.t('profile.push.removed', { label: d.label }));
  }

  protected async test(): Promise<void> {
    await this.run('test', async () => {
      const sent = await this.push.test();
      this.message.set({ text: this.i18n.t(sent ? 'profile.push.testSent' : 'profile.push.testNone'), error: !sent });
    });
  }

  protected saveHour(event: Event): Promise<void> {
    const value = Number((event.target as HTMLSelectElement).value);
    return this.run('trainingPushHour', () => this.profile.setSettings({ trainingPushHour: value }), this.i18n.t('profile.notifications.saved'));
  }

  protected saveQuiet(key: 'quietStart' | 'quietEnd', event: Event): Promise<void> {
    const value = Number((event.target as HTMLSelectElement).value);
    return this.run(key, () => this.profile.setSettings({ [key]: value }), this.i18n.t('profile.notifications.saved'));
  }

  protected hourLabel(hour: number): string {
    return new Date(2000, 0, 1, hour).toLocaleTimeString(this.i18n.locale(), { hour: 'numeric', minute: '2-digit' });
  }

  protected setDraft(key: keyof ReminderDefaults, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.edits.update((e) => ({ ...e, [key]: value }));
  }

  async saveReminders(): Promise<void> {
    if (!this.draftValid()) return;
    const d = this.draft();
    this.busy.set('reminderDefaults');
    this.message.set(null);
    try {
      await this.profile.setSettings({ reminderHour: d.hour, reminderStartDays: d.startDays, reminderEveryDays: d.everyDays });
      this.edits.set({});
      this.message.set({ text: this.i18n.t('profile.notifications.saved'), error: false });
    } catch (err) {
      this.message.set({ text: this.i18n.error(toApiError(err).code), error: true });
    } finally {
      this.busy.set(null);
    }
  }

  async save(key: keyof UserNotifications | PushSetting, value: boolean): Promise<void> {
    this.busy.set(key);
    this.message.set(null);
    try {
      await this.profile.setSettings({ [key]: value });
      this.message.set({ text: this.i18n.t('profile.notifications.saved'), error: false });
    } catch (err) {
      this.message.set({ text: this.i18n.error(toApiError(err).code), error: true });
    } finally {
      this.busy.set(null);
    }
  }
}
