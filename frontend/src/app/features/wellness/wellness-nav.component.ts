import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';

/** Pestañas de Bienestar: Mi perfil, Ejercicios y Entrenamiento (más adelante Nutrición) */
@Component({
  selector: 'oh-wellness-nav',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="tabs" [attr.aria-label]="'wellness.title' | t">
      <a
        routerLink="/bienestar"
        routerLinkActive="on"
        [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.profile' | t }}</a
      >
      <a routerLink="/bienestar/ejercicios" routerLinkActive="on" ariaCurrentWhenActive="page">{{
        'wellness.nav.exercises' | t
      }}</a>
      <a routerLink="/bienestar/entrenamiento" routerLinkActive="on" ariaCurrentWhenActive="page">{{
        'wellness.nav.training' | t
      }}</a>
    </nav>
  `,
  styles: `
    .tabs {
      display: flex;
      gap: 4px;
      overflow-x: auto;
      scrollbar-width: none;
      border-bottom: 1px solid var(--oh-border);
    }
    a {
      flex: none;
      padding: 10px 14px;
      margin-bottom: -1px;
      border-bottom: 3px solid transparent;
      color: var(--oh-text-muted);
      text-decoration: none;
      font-weight: 600;
    }
    a.on {
      color: var(--oh-primary);
      border-bottom-color: var(--oh-primary);
    }
  `,
})
export class WellnessNavComponent {}
