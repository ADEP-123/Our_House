import type { FoodCandidate } from './foods.service';

/**
 * Open Food Facts (ODbL): se consulta desde el navegador (permite CORS y así el límite de búsquedas es por persona,
 * no del servidor). Valores por 100 g o 100 ml.
 */
const BASE = 'https://world.openfoodfacts.org';
const FIELDS = [
  'code',
  'product_name',
  'product_name_es',
  'product_name_en',
  'brands',
  'nutriments',
  'serving_size',
  'serving_quantity',
  'product_quantity_unit',
  'quantity',
  'nutriscore_grade',
  'nova_group',
  'countries_tags',
].join(',');

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_es?: string;
  product_name_en?: string;
  brands?: string;
  nutriments?: Record<string, number | string | undefined>;
  serving_size?: string;
  serving_quantity?: number | string;
  product_quantity_unit?: string;
  quantity?: string;
  nutriscore_grade?: string;
  nova_group?: number;
  countries_tags?: string[];
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Producto de Open Food Facts como candidato a alimento propio (null si no trae código) */
export function fromOff(p: OffProduct, locale: 'es' | 'en'): FoodCandidate | null {
  if (!p.code) return null;
  const n = p.nutriments ?? {};
  const kj = num(n['energy_100g']);
  const kcal = num(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  const req = [kcal, num(n['proteins_100g']), num(n['carbohydrates_100g']), num(n['fat_100g'])];
  const opt = (k: string) => {
    const v = num(n[k]);
    return v === null ? null : round1(v);
  };
  const sodium = num(n['sodium_100g']);
  const serving = num(p.serving_quantity);
  const name =
    (locale === 'es' ? p.product_name_es : p.product_name_en) ||
    p.product_name ||
    p.product_name_en ||
    p.product_name_es ||
    '';
  const basis =
    p.product_quantity_unit === 'ml' || /\d\s*(ml|cl|l)\b/i.test(p.quantity ?? '') ? 'ml' : 'g';
  return {
    source: 'off',
    sourceRef: p.code,
    name: name.trim().slice(0, 80),
    brand: p.brands?.split(',')[0]?.trim().slice(0, 60) || null,
    basis,
    kcal: kcal === null ? 0 : Math.round(kcal),
    protein: round1(req[1] ?? 0),
    carbs: round1(req[2] ?? 0),
    fat: round1(req[3] ?? 0),
    fiber: opt('fiber_100g'),
    sugar: opt('sugars_100g'),
    sodium: sodium === null ? null : Math.round(sodium * 1000),
    portions: serving ? [{ name: (p.serving_size || '1').slice(0, 40), g: round1(serving) }] : [],
    barcode: /^\d{6,14}$/.test(p.code) ? p.code : null,
    nutriscore: /^[a-e]$/.test(p.nutriscore_grade ?? '') ? p.nutriscore_grade! : null,
    nova: p.nova_group && p.nova_group >= 1 && p.nova_group <= 4 ? p.nova_group : null,
    incomplete: req.some((v) => v === null) || !name.trim(),
  };
}

/** null si no existe */
export async function offByBarcode(
  code: string,
  locale: 'es' | 'en',
): Promise<FoodCandidate | null> {
  const res = await fetch(
    `${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`OFF ${res.status}`);
  const body = (await res.json()) as { status?: number; product?: OffProduct };
  return body.status === 1 && body.product ? fromOff({ code, ...body.product }, locale) : null;
}

/** Búsqueda por nombre: primero los vendidos en EE. UU. */
export async function offSearch(q: string, locale: 'es' | 'en'): Promise<FoodCandidate[]> {
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=24&fields=${FIELDS}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OFF ${res.status}`);
  const { products = [] } = (await res.json()) as { products?: OffProduct[] };
  const us = (p: OffProduct) => (p.countries_tags ?? []).includes('en:united-states');
  return [...products.filter(us), ...products.filter((p) => !us(p))]
    .map((p) => fromOff(p, locale))
    .filter((c): c is FoodCandidate => !!c && !!c.name);
}
