import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';

/** Pestañas de Bienestar: Mi perfil, Progreso, Ejercicios, Entrenamiento y Nutrición */
@Component({
  selector: 'oh-wellness-nav',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="tabs" [attr.aria-label]="'wellness.title' | t">
      <a
        #t1
        routerLink="/bienestar"
        routerLinkActive="on"
        (isActiveChange)="reveal($event, t1)"
        [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.profile' | t }}</a
      >
      <a
        #t5
        routerLink="/bienestar/progreso"
        routerLinkActive="on"
        (isActiveChange)="reveal($event, t5)"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.progress' | t }}</a
      >
      <a
        #t2
        routerLink="/bienestar/ejercicios"
        routerLinkActive="on"
        (isActiveChange)="reveal($event, t2)"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.exercises' | t }}</a
      >
      <a
        #t3
        routerLink="/bienestar/entrenamiento"
        routerLinkActive="on"
        (isActiveChange)="reveal($event, t3)"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.training' | t }}</a
      >
      <a
        #t4
        routerLink="/bienestar/nutricion"
        routerLinkActive="on"
        (isActiveChange)="reveal($event, t4)"
        ariaCurrentWhenActive="page"
        >{{ 'wellness.nav.nutrition' | t }}</a
      >
    </nav>
  `,
  styles: `
    /* Con 5 pestañas no caben en el celular: la barra se desplaza sola sin ensanchar la página */
    :host {
      display: block;
      min-width: 0;
    }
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
export class WellnessNavComponent {
  /** Que la pestaña activa se vea aunque quede fuera de la pantalla en el celular */
  protected reveal(active: boolean, el: HTMLElement): void {
    if (active) setTimeout(() => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
}
