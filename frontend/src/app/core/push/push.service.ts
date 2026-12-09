import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { I18n } from '../i18n/i18n.service';
import { deviceLabel, needsInstall } from './device-label';

export interface PushDevice {
  id: string;
  label: string;
  endpoint: string;
  createdAt: string;
  lastSeenAt: string;
}

/**
 * Avisos push de este navegador con el service worker de Angular (SwPush). Al iniciar sesión, si el navegador ya
 * tenía una suscripción, se vuelve a registrar con la cuenta actual (el mismo navegador puede cambiar de cuenta).
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly http = inject(HttpClient);
  private readonly swPush = inject(SwPush);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;

  /** El servidor tiene llaves VAPID (si no, no se muestra nada de push) */
  readonly config = signal<{ enabled: boolean; publicKey: string | null } | null>(null);
  readonly devices = signal<PushDevice[]>([]);
  /** La suscripción de este navegador (null si no tiene) */
  readonly subscription = toSignal(this.swPush.subscription, { initialValue: null });
  readonly permission = signal<NotificationPermission | 'unsupported'>(
    this.window && 'Notification' in this.window
      ? this.window.Notification.permission
      : 'unsupported',
  );

  /** Este navegador puede recibir push (con service worker; en desarrollo no hay) */
  readonly supported = this.swPush.isEnabled && this.permission() !== 'unsupported';
  readonly needsInstall = needsInstall(
    this.window?.navigator.userAgent ?? '',
    !!this.window?.matchMedia?.('(display-mode: standalone)').matches,
    this.window?.navigator.maxTouchPoints ?? 0,
  );
  readonly thisDevice = computed(() => {
    const endpoint = this.subscription()?.endpoint;
    return this.devices().find((d) => d.endpoint === endpoint) ?? null;
  });

  start(): void {
    effect(() => {
      const user = this.auth.user();
      const sub = this.subscription();
      if (user && sub) untracked(() => void this.register(sub).catch(() => undefined));
    });
  }

  async loadConfig(): Promise<void> {
    if (this.config()) return;
    this.config.set(
      await firstValueFrom(
        this.http.get<{ enabled: boolean; publicKey: string | null }>('/api/push/config'),
      ),
    );
  }

  async loadDevices(): Promise<void> {
    this.devices.set(
      (await firstValueFrom(this.http.get<{ devices: PushDevice[] }>('/api/push/devices'))).devices,
    );
  }

  private async register(sub: PushSubscription): Promise<void> {
    const json = sub.toJSON();
    const { devices } = await firstValueFrom(
      this.http.put<{ devices: PushDevice[] }>('/api/push/devices', {
        endpoint: json.endpoint,
        keys: json.keys,
        label: deviceLabel(this.window?.navigator.userAgent ?? '', this.i18n.locale()),
      }),
    );
    this.devices.set(devices);
  }

  /** Pide permiso al navegador y activa los avisos en este dispositivo */
  async enable(): Promise<void> {
    await this.loadConfig();
    const key = this.config()?.publicKey;
    if (!key) throw new Error('PUSH_DISABLED');
    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: key });
      await this.register(sub);
    } finally {
      if (this.window && 'Notification' in this.window)
        this.permission.set(this.window.Notification.permission);
    }
  }

  /** Quita un dispositivo; si es este, también deja de escuchar en el navegador */
  async remove(device: PushDevice): Promise<void> {
    if (device.endpoint === this.subscription()?.endpoint)
      await this.swPush.unsubscribe().catch(() => undefined);
    this.devices.set(
      (
        await firstValueFrom(
          this.http.delete<{ devices: PushDevice[] }>(`/api/push/devices/${device.id}`),
        )
      ).devices,
    );
  }

  async test(): Promise<number> {
    return (
      await firstValueFrom(
        this.http.post<{ sent: number }>('/api/push/test', { locale: this.i18n.locale() }),
      )
    ).sent;
  }
}
