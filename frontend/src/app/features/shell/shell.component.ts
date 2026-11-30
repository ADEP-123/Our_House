import { Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IconComponent, IconName } from '../../shared/icon.component';
import { SyncBannerComponent } from './sync-banner.component';

interface NavItem {
  path: string;
  label: TranslationKey;
  icon: IconName;
  /** En el celular va dentro de "Más" (la barra inferior tiene espacio para seis) */
  more?: boolean;
}

/**
 * Estructura de la app con sesión iniciada.
 * Móvil: barra superior + navegación inferior. Escritorio: riel lateral (Material navigation rail).
 */
@Component({
  selector: 'oh-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, IconComponent, SyncBannerComponent],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);

  protected readonly nav: NavItem[] = [
    { path: '/inicio', label: 'shell.home', icon: 'home' },
    { path: '/mis-tareas', label: 'shell.myTasks', icon: 'task' },
    { path: '/listas', label: 'shell.lists', icon: 'list' },
    { path: '/finanzas', label: 'shell.finance', icon: 'wallet' },
    { path: '/bienestar', label: 'shell.wellness', icon: 'heart' },
    { path: '/familias', label: 'shell.families', icon: 'family', more: true },
    { path: '/apariencia', label: 'shell.appearance', icon: 'palette', more: true },
    { path: '/perfil', label: 'shell.profile', icon: 'user', more: true },
  ];
  protected readonly moreItems = this.nav.filter((i) => i.more);

  private readonly router = inject(Router);
  private readonly moreSheet = viewChild.required<ElementRef<HTMLDialogElement>>('moreSheet');
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => (e as NavigationEnd).urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** "Más" se marca cuando la pantalla abierta es una de las que guarda */
  protected readonly moreActive = computed(() =>
    this.moreItems.some((i) => this.url().split(/[?#]/)[0]!.startsWith(i.path)),
  );

  protected openMore(): void {
    this.moreSheet().nativeElement.showModal();
  }

  protected closeMore(): void {
    this.moreSheet().nativeElement.close();
  }

  /** Tocar fuera de la hoja (el fondo del diálogo) la cierra */
  protected backdrop(event: MouseEvent): void {
    if (event.target === this.moreSheet().nativeElement) this.closeMore();
  }

  logout(): void {
    void this.auth.logout();
  }
}
