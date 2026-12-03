import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TPipe } from '../../../core/i18n/t.pipe';

/** Dentro de Nutrición: Hoy (registro diario) | Menú | Alimentos | Recetas */
@Component({
  selector: 'oh-nutrition-tabs',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="seg" [attr.aria-label]="'wellness.nav.nutrition' | t">
      <a
        routerLink="/bienestar/nutricion"
        routerLinkActive="on"
        [routerLinkActiveOptions]="exact"
        ariaCurrentWhenActive="page"
      >
        {{ 'wellness.log.today' | t }}
      </a>
      <a routerLink="/bienestar/nutricion/menu" routerLinkActive="on" ariaCurrentWhenActive="page">
        {{ 'wellness.menu.tab' | t }}
      </a>
      <a
        routerLink="/bienestar/nutricion/alimentos"
        routerLinkActive="on"
        ariaCurrentWhenActive="page"
      >
        {{ 'wellness.nutrition.back' | t }}
      </a>
      <a
        routerLink="/bienestar/nutricion/recetas"
        routerLinkActive="on"
        ariaCurrentWhenActive="page"
      >
        {{ 'wellness.recipes.title' | t }}
      </a>
    </nav>
  `,
  styles: `
    .seg {
      display: inline-flex;
      padding: 3px;
      border: 1px solid var(--oh-border-strong);
      border-radius: 999px;
    }
    a {
      display: inline-flex;
      align-items: center;
      min-height: 34px;
      padding: 0 14px;
      border-radius: 999px;
      color: var(--oh-text);
      font-size: 0.875rem;
      font-weight: 600;
      text-decoration: none;
    }
    a.on {
      background: var(--oh-primary);
      color: var(--oh-on-primary);
    }
  `,
})
export class NutritionTabsComponent {
  /** Hoy queda activa con ?fecha= */
  protected readonly exact = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  } as const;
}
