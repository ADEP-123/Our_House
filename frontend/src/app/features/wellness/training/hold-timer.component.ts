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
import { beep } from './rest-timer.component';

const COUNTDOWN_MS = 3000;

/**
 * Una serie por tiempo: cuenta 3-2-1 y luego la cuenta regresiva con barra. Al llegar a cero suena y vibra
 * y avisa lo aguantado; "Parar" antes avisa lo que se llevaba. Se basa en la hora (sigue bien aunque la
 * pantalla se apague un momento).
 */
@Component({
  selector: 'oh-hold-timer',
  imports: [TPipe],
  template: `
    <div class="box" role="timer" [attr.aria-label]="label()">
      <div class="fill" [style.width.%]="pct()"></div>
      <div class="content">
        <span class="label">
          {{ counting() ? ('wellness.training.session.getReady' | t) : label() }}
        </span>
        <strong class="time" aria-live="off">{{ shown() }}</strong>
        <button type="button" class="oh-btn oh-btn--filled" (click)="stop()">
          {{
            (counting() ? 'wellness.training.session.cancel' : 'wellness.training.session.stop') | t
          }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .box {
      position: relative;
      overflow: hidden;
      margin-top: 12px;
      border-radius: var(--oh-radius-lg);
      background: var(--oh-primary);
      color: var(--oh-on-primary);
    }
    .fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: rgb(255 255 255 / 0.18);
      transition: width 0.1s linear;
    }
    .content {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
    }
    .label {
      font-size: 0.9375rem;
      font-weight: 600;
    }
    .time {
      margin-left: auto;
      font-size: 2rem;
      font-variant-numeric: tabular-nums;
    }
    .oh-btn--filled {
      background: var(--oh-on-primary);
      color: var(--oh-primary);
    }
  `,
})
export class HoldTimerComponent {
  /** Segundos de la serie */
  readonly seconds = input.required<number>();
  readonly label = input('');
  /** Segundos aguantados (al terminar o al parar) */
  readonly finished = output<number>();
  /** Se canceló durante el 3-2-1 */
  readonly cancel = output();

  private readonly started = Date.now();
  private readonly now = signal(Date.now());
  private ended = false;

  protected readonly counting = computed(() => this.now() - this.started < COUNTDOWN_MS);
  private readonly heldMs = computed(() => Math.max(0, this.now() - this.started - COUNTDOWN_MS));
  protected readonly shown = computed(() => {
    if (this.counting())
      return String(Math.ceil((COUNTDOWN_MS - (this.now() - this.started)) / 1000));
    const left = Math.max(0, this.seconds() - Math.floor(this.heldMs() / 1000));
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  });
  protected readonly pct = computed(() =>
    this.counting() ? 0 : Math.min(100, (this.heldMs() / (this.seconds() * 1000)) * 100),
  );

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 100);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      if (!this.ended && this.heldMs() >= this.seconds() * 1000) {
        this.ended = true;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
          navigator.vibrate([200, 100, 200]);
        beep();
        this.finished.emit(this.seconds());
      }
    });
  }

  protected stop(): void {
    if (this.ended) return;
    this.ended = true;
    if (this.counting()) this.cancel.emit();
    else this.finished.emit(Math.floor(this.heldMs() / 1000));
  }
}
