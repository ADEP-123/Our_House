/** Nombre corto del dispositivo para la lista de Perfil: "Chrome en Android", "Safari on iPhone" */
export function deviceLabel(ua: string, locale: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /Firefox|FxiOS/.test(ua)
        ? 'Firefox'
        : /Chrome|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari/.test(ua)
            ? 'Safari'
            : null;
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  const on = locale.startsWith('en') ? 'on' : 'en';
  if (browser && os) return `${browser} ${on} ${os}`;
  return browser ?? os ?? (locale.startsWith('en') ? 'Browser' : 'Navegador');
}

/** iPhone o iPad con la app abierta en Safari (no instalada): ahí el push solo funciona instalándola */
export function needsInstall(ua: string, standalone: boolean, maxTouchPoints = 0): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  return ios && !standalone;
}
