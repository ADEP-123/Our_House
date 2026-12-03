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

// ---------- Recetas ----------

export const RECIPE_TAGS = ['breakfast', 'lunch', 'dinner', 'snack', 'vegetarian', 'gluten_free'] as const;
export type RecipeTag = (typeof RECIPE_TAGS)[number];

/** Ingrediente guardado: cantidad (g o ml) y la copia de los valores por 100 del alimento al guardar */
export interface RecipeIngredient extends Nutrients {
  /** 'generic:<ndb>' o 'food:<id>' */
  ref: string;
  name: string;
  basis: 'g' | 'ml';
  amount: number;
  /** Cómo lo eligió la persona, p. ej. "2 × 1 taza" (solo para mostrar) */
  label: string | null;
}

/**
 * Valores por porción de una receta por ingredientes. Fibra, azúcar y sodio suman los ingredientes que los traen
 * (null si ninguno los trae).
 */
export function recipePerServing(ingredients: readonly (Nutrients & { amount: number })[], servings: number): Nutrients {
  const total = (k: (typeof NUTRIENT_KEYS)[number]) => {
    const known = ingredients.filter((i) => i[k] !== null);
    return known.length ? known.reduce((sum, i) => sum + (i[k] as number) * (i.amount / 100), 0) : null;
  };
  const per = (k: (typeof NUTRIENT_KEYS)[number], digits: number) => {
    const t = total(k);
    return t === null ? null : Math.round((t / servings) * 10 ** digits) / 10 ** digits;
  };
  return {
    kcal: per('kcal', 0) ?? 0,
    protein: per('protein', 1) ?? 0,
    carbs: per('carbs', 1) ?? 0,
    fat: per('fat', 1) ?? 0,
    fiber: per('fiber', 1),
    sugar: per('sugar', 1),
    sodium: per('sodium', 0),
  };
}

// ---------- Registro diario ----------

/** Comidas por defecto (los nombres los pone la app en el idioma de la persona) */
export const DEFAULT_MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

/** Referencias generales del día, solo informativas */
export const FIBER_REF = { min: 25, max: 30 };
export const SODIUM_MAX = 2300;

/** Calorías de unas metas en gramos (4 / 4 / 9) */
export const kcalOfMacros = (protein: number, carbs: number, fat: number) => Math.round(4 * protein + 4 * carbs + 9 * fat);

/** Meta de agua sugerida: 35 ml por kg, de 50 en 50; sin peso, 2 litros */
export const waterGoal = (weightKg: number | null) => (weightKg ? Math.round((35 * weightKg) / 50) * 50 : 2000);

/** Suma del día (fibra, azúcar y sodio: null si ninguna entrada los trae) */
export function sumNutrients(entries: readonly Nutrients[]): Nutrients {
  const sum = (k: (typeof NUTRIENT_KEYS)[number]) => {
    const known = entries.filter((e) => e[k] !== null);
    return known.length ? known.reduce((s, e) => s + (e[k] as number), 0) : null;
  };
  const r1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    kcal: Math.round(sum('kcal') ?? 0),
    protein: r1(sum('protein')) ?? 0,
    carbs: r1(sum('carbs')) ?? 0,
    fat: r1(sum('fat')) ?? 0,
    fiber: r1(sum('fiber')),
    sugar: r1(sum('sugar')),
    sodium: sum('sodium') === null ? null : Math.round(sum('sodium')!),
  };
}

/** Aviso de calorías del día: 'near' desde el 80 %, 'over' desde el 100 % */
export function kcalAlert(eaten: number, target: number | null): 'near' | 'over' | null {
  if (!target) return null;
  return eaten >= target ? 'over' : eaten >= target * 0.8 ? 'near' : null;
}

/** Lunes de la semana de una fecha AAAA-MM-DD */
export function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Cantidad para la lista de compras en las unidades de la persona, redondeada hacia arriba (mejor que sobre):
 * g/kg y ml/l, o oz/lb y fl oz.
 */
export function shoppingAmount(amount: number, basis: 'g' | 'ml', units: 'metric' | 'imperial'): { amount: number; unit: string } {
  const up = (v: number, step: number) => Math.round(Math.ceil(v / step - 1e-9) * step * 100) / 100;
  if (units === 'metric') {
    if (amount < 1000) return { amount: up(amount, 10), unit: basis };
    return { amount: up(amount / 1000, 0.1), unit: basis === 'g' ? 'kg' : 'l' };
  }
  if (basis === 'ml') return { amount: up(amount / 29.5735, 0.5), unit: 'fl oz' };
  const oz = amount / 28.3495;
  return oz < 16 ? { amount: up(oz, 0.5), unit: 'oz' } : { amount: up(oz / 16, 0.1), unit: 'lb' };
}
