import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { I18n } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ProfileService } from '../profile/profile.service';

/** Modo sin números de la persona: oculta peso, medidas y calorías en Bienestar (se llama en el contexto de inyección) */
export function hideNumbers() {
  const auth = inject(AuthService);
  return computed(() => !!auth.user()?.hideNumbers);
}

/** Interruptor del modo sin números (en Mi perfil y en Progreso) */
@Component({
  selector: 'oh-numbers-toggle',
  imports: [TPipe],
  template: `
    <label class="toggle">
      <input
        type="checkbox"
        role="switch"
        [checked]="on()"
        [disabled]="busy()"
        (change)="save($any($event.target))"
      />
      <span>
        <strong>{{ 'wellness.numbers.label' | t }}</strong>
        <small>{{ 'wellness.numbers.hint' | t }}</small>
      </span>
    </label>
    @if (error(); as e) {
      <p class="oh-alert is-error" role="alert">{{ e }}</p>
    }
  `,
  styles: `
    .toggle {
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
    }
    span {
      display: grid;
    }
    small {
      color: var(--oh-text-muted);
    }
    input[role='switch'] {
      appearance: none;
      flex: none;
      width: 44px;
      height: 26px;
      margin: 0;
      border-radius: 999px;
      background: color-mix(in srgb, var(--oh-text) 22%, transparent);
      position: relative;
      cursor: pointer;
      transition: background 0.15s;
    }
    input[role='switch']::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
      transition: transform 0.15s;
    }
    input[role='switch']:checked {
      background: var(--oh-primary);
    }
    input[role='switch']:checked::after {
      transform: translateX(18px);
    }
    input[role='switch']:focus-visible {
      outline: 2px solid var(--oh-primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      input[role='switch'],
      input[role='switch']::after {
        transition: none;
      }
    }
  `,
})
export class NumbersToggleComponent {
  private readonly profile = inject(ProfileService);
  private readonly i18n = inject(I18n);
  protected readonly on = hideNumbers();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(box: HTMLInputElement): Promise<void> {
    this.busy.set(true);
    try {
      await this.profile.setSettings({ hideNumbers: box.checked });
      this.error.set(null);
    } catch {
      box.checked = this.on();
      this.error.set(this.i18n.t('wellness.numbers.error'));
    } finally {
      this.busy.set(false);
    }
  }
}
