import {
  decimalForInput,
  defaultUnits,
  feetInches,
  formatHeight,
  formatWeight,
  formatWeightDelta,
  fromFeetInches,
  parseDecimal,
  toCm,
  toKg,
  weightIn,
} from './units';
import { change4w, defaultRange, latestMeasures, niceAxis, weighInsIn } from './wellness-logic';
import { Measurement } from './wellness.models';

const m = (
  date: string,
  weightKg: number | null,
  extra: Partial<Measurement> = {},
): Measurement => ({
  id: date,
  date,
  weightKg,
  trendKg: weightKg,
  bodyFatPct: null,
  estimatedFatPct: null,
  waistCm: null,
  neckCm: null,
  hipCm: null,
  armCm: null,
  thighCm: null,
  note: null,
  ...extra,
});

describe('bienestar: unidades', () => {
  it('lb/in para inglés y kg/cm para español', () => {
    expect(defaultUnits('en')).toBe('imperial');
    expect(defaultUnits('es')).toBe('metric');
  });

  it('convierte y vuelve sin perder precisión útil', () => {
    expect(weightIn(80, 'imperial')).toBe(176.4);
    expect(toKg(176.4, 'imperial')).toBe(80.01);
    expect(toCm(35.4, 'imperial')).toBe(89.92);
    expect(weightIn(80, 'metric')).toBe(80);
  });

  it('estatura en pies y pulgadas', () => {
    expect(feetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(fromFeetInches(5, 11)).toBe(180.3);
    expect(formatHeight(180, 'imperial', 'en')).toBe('5′11″');
    expect(formatHeight(180, 'metric', 'es')).toBe('180 cm');
  });

  it('lee la coma o el punto decimal', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal(' 72.5 ')).toBe(72.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('7a')).toBeNull();
    expect(parseDecimal('1.000,5')).toBeNull();
    expect(decimalForInput(72.5, 'es')).toBe('72,5');
    expect(decimalForInput(72.5, 'en')).toBe('72.5');
  });

  it('formatos con signo y unidad', () => {
    expect(formatWeight(80.25, 'metric', 'es')).toBe('80,3 kg');
    expect(formatWeightDelta(-0.4, 'metric', 'es')).toBe('−0,4 kg');
    expect(formatWeightDelta(1, 'imperial', 'en')).toBe('+2.2 lb');
  });
});

describe('bienestar: gráfica e historial', () => {
  const list = [
    m('2026-01-01', 82),
    m('2026-05-01', 80),
    m('2026-05-20', 79, { waistCm: 90 }),
    m('2026-05-28', null, { neckCm: 40 }),
  ];

  it('pesajes del rango y el rango por defecto con al menos dos', () => {
    expect(weighInsIn(list, 'm1', '2026-06-10').map((x) => x.date)).toEqual(['2026-05-20']);
    expect(weighInsIn(list, 'm3', '2026-06-10')).toHaveLength(2);
    expect(weighInsIn(list, 'all', '2026-06-10')).toHaveLength(3);
    expect(defaultRange(list, '2026-06-10')).toBe('m3');
    expect(defaultRange(list, '2026-06-01')).toBe('m1');
    expect(defaultRange([m('2026-01-01', 80)], '2026-06-01')).toBe('all');
  });

  it('eje con marcas redondas', () => {
    expect(niceAxis(78.2, 81.6)).toEqual({ min: 78, max: 82, ticks: [78, 79, 80, 81, 82] });
    expect(niceAxis(80, 80).ticks.length).toBeGreaterThanOrEqual(3);
  });

  it('cambio de las últimas 4 semanas y últimas medidas', () => {
    expect(change4w(list, '2026-06-01')).toBe(-1);
    expect(change4w([m('2026-05-01', 80)], '2026-06-01')).toBeNull();
    expect(latestMeasures(list)).toEqual({
      neckCm: 40,
      armCm: null,
      waistCm: 90,
      hipCm: null,
      thighCm: null,
    });
  });
});
