import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { es } from './es';
import type { esWellness } from './es-wellness';

export type Locale = 'es' | 'en';

type DeepStrings<T> = { [K in keyof T]: T[K] extends string ? string : DeepStrings<T[K]> };
/** El diccionario que va en el paquete inicial */
export type Dictionary = DeepStrings<typeof es>;
/** Los textos de Bienestar, que se cargan aparte al entrar a /bienestar */
export type WellnessDictionary = DeepStrings<typeof esWellness>;

/** Todas las claves válidas, ej. 'auth.login.title'. Un error de tipeo no compila. */
type Path<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Path<T[K]>}`;
}[keyof T & string];
export type TranslationKey = Path<Dictionary & WellnessDictionary>;

/**
 * El español va en el paquete inicial; el inglés se descarga aparte solo si alguien lo usa
 * (el service worker lo guarda junto con el resto de la app, así que funciona sin conexión).
 */
const LOADERS: Record<Locale, () => Promise<Dictionary>> = {
  es: () => Promise.resolve(es),
  en: () => import('./en').then((m) => m.en),
};
const STORAGE_KEY = 'oh_locale';

/** Partes del diccionario que se descargan solo al usarlas (el módulo que las pide llama a loadSection) */
export type Section = 'wellness';
const SECTIONS: Record<Section, Record<Locale, () => Promise<object>>> = {
  wellness: {
    es: () => import('./es-wellness').then((m) => m.esWellness),
    en: () => import('./en-wellness').then((m) => m.enWellness),
  },
};

/** Suma una parte al diccionario (las ramas que ya existen, como tutorial, se completan) */
function merge<T extends object>(base: T, extra: object): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(extra)) {
    const current = out[key];
    out[key] =
      typeof value === 'object' && typeof current === 'object' && current
        ? merge(current as object, value as object)
        : value;
  }
  return out as T;
}

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch {
    // almacenamiento no disponible: se usa el idioma del navegador
  }
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

/**
 * Traducciones en tiempo de ejecución con signals: cambiar de idioma actualiza
 * la pantalla al instante, sin recargar ni mantener dos builds.
 * Antes de mostrar la app se espera `ready()` (provideAppInitializer en app.config.ts),
 * así quien usa inglés nunca ve la pantalla en español.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<Locale>('es');
  private readonly loaded = signal<Partial<Record<Locale, Dictionary>>>({ es });
  private readonly wanted = initialLocale();
  /** Partes pedidas: se cargan también al cambiar de idioma */
  private readonly sections = new Set<Section>();
  /** 'es:wellness', 'en:wellness'… ya sumadas a su diccionario */
  private readonly merged = new Set<string>();

  readonly locale = this.current.asReadonly();
  private readonly dictionary = computed(() => this.loaded()[this.current()] ?? es);

  constructor() {
    this.document.documentElement.lang = this.current();
  }

  /** Carga el idioma con el que arranca la persona (el guardado o el del navegador) */
  ready(): Promise<void> {
    return this.setLocale(this.wanted, false);
  }

  /** Cambia de idioma cuando su diccionario ya está cargado. Sin red y sin la copia del service worker, queda el actual. */
  async setLocale(locale: Locale, remember = true): Promise<void> {
    if (!this.loaded()[locale]) {
      try {
        const dictionary = await LOADERS[locale]();
        this.loaded.update((all) => ({ ...all, [locale]: dictionary }));
      } catch {
        return;
      }
    }
    await Promise.all([...this.sections].map((s) => this.addSection(locale, s)));
    this.current.set(locale);
    this.document.documentElement.lang = locale;
    if (!remember) return;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // sin almacenamiento: el idioma vale solo para esta visita
    }
  }

  /**
   * Carga una parte del diccionario en el idioma actual (y en los que se elijan después).
   * Sin red y sin la copia del service worker se sigue igual: las claves de esa parte se ven tal cual.
   */
  loadSection(section: Section): Promise<void> {
    this.sections.add(section);
    return this.addSection(this.current(), section);
  }

  private async addSection(locale: Locale, section: Section): Promise<void> {
    const id = `${locale}:${section}`;
    if (this.merged.has(id)) return;
    try {
      const texts = await SECTIONS[section][locale]();
      if (this.merged.has(id)) return;
      this.merged.add(id);
      this.loaded.update((all) => ({ ...all, [locale]: merge(all[locale] ?? es, texts) }));
    } catch {
      // sin red: se reintenta la próxima vez que se pida
    }
  }

  /** Traduce una clave y reemplaza {parametros}. */
  t(key: TranslationKey, params?: Record<string, string | number>): string {
    const value = key
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)?.[part],
        this.dictionary(),
      );
    const text = typeof value === 'string' ? value : key;
    return params
      ? text.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`))
      : text;
  }

  /** Traduce un código de error de la API (con sus datos, ej. {attemptsLeft}); si no existe, usa el genérico. */
  error(code: string | undefined, params?: Record<string, unknown>): string {
    const errors = this.dictionary().errors as Record<string, string>;
    const text = (code && errors[code]) || errors['INTERNAL']!;
    return params
      ? text.replace(/\{(\w+)\}/g, (match, name: string) =>
          params[name] === undefined ? match : String(params[name]),
        )
      : text;
  }
}
