import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';

/**
 * Descanso entre series: cuenta regresiva fija abajo con "+30 s" y "Saltar". Al llegar a cero vibra
 * (y suena si la persona lo activó) y avisa para cerrarse. Se basa en la hora de fin, así sigue bien
 * aunque la pantalla se apague o la app pase a segundo plano.
 */
@Component({
  selector: 'oh-rest-timer',
  imports: [TPipe],
  template: `
    @if (until()) {
      <div class="bar" role="timer" [attr.aria-label]="'wellness.training.session.rest' | t">
        <div class="fill" [style.width.%]="pct()"></div>
        <div class="content">
          <span class="label">{{ 'wellness.training.session.rest' | t }}</span>
          <strong class="time" aria-live="off">{{ clock() }}</strong>
          <span class="actions">
            <button type="button" class="oh-btn oh-btn--tonal" (click)="add.emit(30)">+30 s</button>
            <button type="button" class="oh-btn oh-btn--filled" (click)="skip.emit()">
              {{ 'wellness.training.session.skip' | t }}
            </button>
          </span>
        </div>
      </div>
    }
  `,
  styles: `
    .bar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: calc(72px + env(safe-area-inset-bottom));
      z-index: 3;
      overflow: hidden;
      background: var(--oh-primary);
      color: var(--oh-on-primary);
      box-shadow: 0 -6px 24px rgb(0 0 0 / 0.2);
    }
    @media (min-width: 840px) {
      .bar {
        left: auto;
        right: 24px;
        bottom: 24px;
        width: 380px;
        border-radius: var(--oh-radius-lg);
      }
    }
    .fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: rgb(255 255 255 / 0.14);
      transition: width 0.25s linear;
    }
    .content {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
    }
    .label {
      font-size: 0.875rem;
      font-weight: 600;
      opacity: 0.85;
    }
    .time {
      font-size: 1.75rem;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
    }
    .actions {
      display: flex;
      gap: 6px;
      margin-left: auto;
    }
    .oh-btn--filled {
      background: var(--oh-on-primary);
      color: var(--oh-primary);
    }
    .oh-btn--tonal {
      background: rgb(255 255 255 / 0.18);
      color: var(--oh-on-primary);
    }
  `,
})
export class RestTimerComponent {
  /** Fin del descanso (ms) */
  readonly until = input<number | null>(null);
  /** Duración total (s) */
  readonly total = input(0);
  readonly sound = input(false);
  readonly add = output<number>();
  readonly skip = output();
  readonly ended = output();

  private readonly now = signal(Date.now());
  protected readonly left = computed(() =>
    Math.max(0, Math.ceil(((this.until() ?? 0) - this.now()) / 1000)),
  );
  protected readonly pct = computed(() => (this.total() ? (this.left() / this.total()) * 100 : 0));
  protected readonly clock = computed(() => {
    const s = this.left();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 250);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      if (this.until() && this.left() === 0) {
        this.alert();
        this.ended.emit();
      }
    });
  }

  private alert(): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
      navigator.vibrate([200, 100, 200]);
    if (this.sound()) beep();
  }
}

/** Dos pitidos cortos (también al terminar una serie por tiempo) */
export function beep(): void {
  try {
    const ctx = new AudioContext();
    [0, 0.3].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.2, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.25);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Sin audio: queda la vibración
  }
}
