/** Moneda por cuenta: lista de monedas y sus nombres (sin dependencias de Angular). */

const FALLBACK = ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'BRL', 'GBP', 'CAD'];

export function currencyName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Todas las monedas que conoce el navegador, con su nombre en el idioma de la persona */
export function currencyOptions(locale: string): { code: string; name: string }[] {
  const codes =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : FALLBACK;
  return codes.map((code) => ({ code, name: currencyName(code, locale) }));
}
