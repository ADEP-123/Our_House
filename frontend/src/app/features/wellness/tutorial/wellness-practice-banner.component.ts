import { Component, computed, inject } from '@angular/core';
import { PracticeBannerComponent } from '../../tutorial/practice-banner.component';
import { TutorialService } from '../../tutorial/tutorial.service';

/** En las pantallas de Bienestar, el aviso de la práctica mientras dura uno de sus tutoriales (no la vuelta rápida) */
@Component({
  selector: 'oh-wellness-practice-banner',
  imports: [PracticeBannerComponent],
  template: `
    @if (show()) {
      <oh-practice-banner />
    }
  `,
})
export class WellnessPracticeBannerComponent {
  private readonly tutorial = inject(TutorialService);
  protected readonly show = computed(() => {
    const id = this.tutorial.tour()?.id ?? '';
    return id.startsWith('wellness-') && id !== 'wellness-intro';
  });
}
