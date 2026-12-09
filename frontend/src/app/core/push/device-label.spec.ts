import { deviceLabel, needsInstall } from './device-label';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const WIN_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const IPAD_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('dispositivo para los avisos', () => {
  it('nombra el navegador y el sistema en el idioma de la app', () => {
    expect(deviceLabel(ANDROID_CHROME, 'es')).toBe('Chrome en Android');
    expect(deviceLabel(IPHONE_SAFARI, 'en')).toBe('Safari on iPhone');
    expect(deviceLabel(WIN_EDGE, 'es')).toBe('Edge en Windows');
    expect(deviceLabel('algo raro', 'es')).toBe('Navegador');
  });

  it('en iPhone y iPad (también el iPad que se presenta como Mac) pide instalar la app', () => {
    expect(needsInstall(IPHONE_SAFARI, false)).toBe(true);
    expect(needsInstall(IPHONE_SAFARI, true)).toBe(false);
    expect(needsInstall(IPAD_DESKTOP, false, 5)).toBe(true);
    expect(needsInstall(IPAD_DESKTOP, false, 0)).toBe(false);
    expect(needsInstall(ANDROID_CHROME, false)).toBe(false);
  });
});
