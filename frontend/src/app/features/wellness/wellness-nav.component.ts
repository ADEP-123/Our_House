import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';

/** Pestañas de Bienestar: Mi perfil y Ejercicios (más adelante Entrenamiento y Nutrición) */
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
    </nav>
  `,
  styles: `
    .tabs {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--oh-border);
    }
    a {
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
