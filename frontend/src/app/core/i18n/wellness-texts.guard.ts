import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { I18n } from './i18n.service';

/** Las pantallas de Bienestar esperan sus textos, que no van en el paquete inicial */
export const wellnessTexts: CanActivateFn = () =>
  inject(I18n)
    .loadSection('wellness')
    .then(() => true);
