/**
 * Alimentos de Bienestar: tipos y cálculos por 100 g (o 100 ml).
 * Copia exacta en frontend/src/app/features/wellness/nutrition/food-calc.ts: si cambia una, cambiar la otra
 * (tests/foods.test.ts lo comprueba). Funciones puras y sin importaciones.
 */

/** Grupos de los genéricos (para filtrar) */
export const FOOD_GROUPS = [
  'fruit',
  'veg',
  'legume',
  'grain',
  'dairy',
  'meat',
  'fish',
  'nut',
  'fat',
  'sweet',
  'cond',
  'drink',
  'fast',
] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

/** Valores por 100 g o 100 ml: kcal y gramos, salvo sodio en mg. Fibra, azúcar y sodio son opcionales. */
export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodium: number | null;
}

export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'] as const;

/** Genérico de USDA SR28: nombre y porciones en los dos idiomas */
export interface GenericFood extends Nutrients {
  id: string;
  group: FoodGroup;
  name: { es: string; en: string };
  portions: { name: { es: string; en: string }; g: number }[];
}

/** Porción con nombre de un alimento propio: cuántos g (o ml) pesa */
export interface FoodPortion {
  name: string;
  g: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Valores de una cantidad (g o ml) a partir de los de 100 */
export function scaleNutrients(n: Nutrients, amount: number): Nutrients {
  const f = amount / 100;
  const s = (v: number | null) => (v === null ? null : round1(v * f));
  return {
    kcal: Math.round(n.kcal * f),
    protein: round1(n.protein * f),
    carbs: round1(n.carbs * f),
    fat: round1(n.fat * f),
    fiber: s(n.fiber),
    sugar: s(n.sugar),
    sodium: n.sodium === null ? null : Math.round(n.sodium * f),
  };
}

/** Desde la etiqueta: valores de una porción de `amount` g (o ml) pasados a 100 */
export function per100(n: Nutrients, amount: number): Nutrients {
  return scaleNutrients(n, (100 / amount) * 100);
}

export type FoodWarning = 'kcal_mismatch' | 'sugar_over_carbs' | 'macros_over_100';

/**
 * Avisos de calidad: calorías que no cuadran con los macros (4/4/9, con margen de 20 % o 20 kcal; el alcohol y
 * la fibra explican diferencias), azúcar mayor que los carbohidratos y macros que pasan de 100 g por 100 g.
 */
export function foodWarnings(n: Nutrients): FoodWarning[] {
  const out: FoodWarning[] = [];
  const fromMacros = 4 * n.protein + 4 * n.carbs + 9 * n.fat;
  if (Math.abs(n.kcal - fromMacros) > Math.max(20, 0.2 * n.kcal)) out.push('kcal_mismatch');
  if (n.sugar !== null && n.sugar > n.carbs + 0.5) out.push('sugar_over_carbs');
  if (n.protein + n.carbs + n.fat > 100.5) out.push('macros_over_100');
  return out;
}
