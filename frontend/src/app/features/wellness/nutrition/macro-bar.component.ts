import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { formatNumber } from '../units';
import type { Nutrients } from './food-calc';

/** Barra de proteína, carbohidratos y grasa según las calorías que aporta cada uno (mismos colores del perfil) */
@Component({
  selector: 'oh-macro-bar',
  template: `
    <span class="bar" role="img" [attr.aria-label]="label()">
      @for (p of parts(); track p.key) {
        <i [class]="p.key" [style.flex-grow]="p.kcal"></i>
      }
    </span>
  `,
  styles: `
    .bar {
      display: flex;
      gap: 2px;
      height: 6px;
      min-width: 48px;
    }
    i {
      flex-basis: 0;
      border-radius: 999px;
    }
    .protein {
      background: var(--oh-primary);
    }
    .carbs {
      background: var(--oh-secondary);
    }
    .fat {
      background: color-mix(in srgb, var(--oh-primary) 35%, var(--oh-secondary));
    }
  `,
})
export class MacroBarComponent {
  readonly value = input.required<Nutrients>();
  private readonly i18n = inject(I18n);

  protected readonly parts = computed(() => {
    const n = this.value();
    return [
      { key: 'protein', kcal: n.protein * 4 },
      { key: 'carbs', kcal: n.carbs * 4 },
      { key: 'fat', kcal: n.fat * 9 },
    ].filter((p) => p.kcal > 0);
  });

  protected readonly label = computed(() => {
    const n = this.value();
    const f = (v: number) => formatNumber(v, this.i18n.locale(), 1);
    return this.i18n.t('wellness.nutrition.macros', {
      p: f(n.protein),
      c: f(n.carbs),
      f: f(n.fat),
    });
  });
}
