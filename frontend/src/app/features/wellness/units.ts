import type { Units } from './wellness.models';

/** Bienestar: se guarda en kg y cm; cada persona ve y escribe en su unidad (kg/cm o lb/in). */

export const LB_PER_KG = 2.20462;
export const CM_PER_IN = 2.54;

/** Unidad por defecto: lb/in para quien usa la app en inglés, kg/cm en español */
export const defaultUnits = (locale: string): Units => (locale === 'en' ? 'imperial' : 'metric');

export const weightUnit = (units: Units) => (units === 'imperial' ? 'lb' : 'kg');
export const lengthUnit = (units: Units) => (units === 'imperial' ? 'in' : 'cm');

/** kg → número en la unidad de la persona (1 decimal) */
export const weightIn = (kg: number, units: Units) =>
  round1(units === 'imperial' ? kg * LB_PER_KG : kg);
export const lengthIn = (cm: number, units: Units) =>
  round1(units === 'imperial' ? cm / CM_PER_IN : cm);

/** De la unidad de la persona a kg / cm (2 decimales, como se guarda) */
export const toKg = (value: number, units: Units) =>
  round2(units === 'imperial' ? value / LB_PER_KG : value);
export const toCm = (value: number, units: Units) =>
  round2(units === 'imperial' ? value * CM_PER_IN : value);

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function formatNumber(n: number, locale: string, digits = 1): string {
  return n.toLocaleString(locale, { maximumFractionDigits: digits });
}

export const formatWeight = (kg: number, units: Units, locale: string) =>
  `${formatNumber(weightIn(kg, units), locale)} ${weightUnit(units)}`;

/** Diferencia de peso con signo (−0,4 kg / +1,2 lb) */
export function formatWeightDelta(kg: number, units: Units, locale: string): string {
  const v = weightIn(kg, units);
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(v), locale)} ${weightUnit(units)}`;
}

export const formatLength = (cm: number, units: Units, locale: string) =>
  `${formatNumber(lengthIn(cm, units), locale)} ${lengthUnit(units)}`;

/** Estatura: 180 cm o 5′11″ */
export function formatHeight(cm: number, units: Units, locale: string): string {
  if (units === 'metric') return `${formatNumber(cm, locale, 0)} cm`;
  const { feet, inches } = feetInches(cm);
  return `${feet}′${inches}″`;
}

export function feetInches(cm: number): { feet: number; inches: number } {
  let total = Math.round(cm / CM_PER_IN);
  const feet = Math.floor(total / 12);
  total -= feet * 12;
  return { feet, inches: total };
}

export const fromFeetInches = (feet: number, inches: number) =>
  round1((feet * 12 + inches) * CM_PER_IN);

/** Número escrito con coma o punto decimal ("72,5", "72.5"); vacío o inválido = null */
export function parseDecimal(text: string): number | null {
  const s = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!s || !/^\d+(\.\d+)?$/.test(s) || (text.match(/[.,]/g)?.length ?? 0) > 1) return null;
  return Number(s);
}

/** Para un campo de texto: con la coma decimal del español */
export const decimalForInput = (n: number | null, locale: string) =>
  n == null ? '' : locale === 'es' ? String(n).replace('.', ',') : String(n);
