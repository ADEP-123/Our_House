import { env } from '../config/env.js';
import type { FoodPortion, Nutrients } from './foods.js';

/** Resultado de USDA FoodData Central listo para guardarse como alimento propio (valores por 100 g) */
export interface UsdaFood extends Nutrients {
  fdcId: string;
  name: string;
  dataType: string;
  portions: FoodPortion[];
}

interface FdcFood {
  fdcId: number;
  description: string;
  dataType: string;
  foodNutrients?: { nutrientNumber?: string; value?: number }[];
  foodMeasures?: { disseminationText?: string; gramWeight?: number }[];
}

const SEARCH = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Búsqueda en USDA (sin productos de marca: esos vienen de Open Food Facts). null sin FDC_API_KEY. */
export async function searchUsda(query: string): Promise<UsdaFood[] | null> {
  if (!env.fdcApiKey) return null;
  const url = new URL(SEARCH);
  url.searchParams.set('api_key', env.fdcApiKey);
  url.searchParams.set('query', query);
  url.searchParams.set('dataType', 'Foundation,SR Legacy,Survey (FNDDS)');
  url.searchParams.set('pageSize', '25');
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`USDA ${res.status}`);
  const { foods = [] } = (await res.json()) as { foods?: FdcFood[] };
  return foods.flatMap((f) => {
    const n = (...ids: string[]) => {
      for (const id of ids) {
        const v = f.foodNutrients?.find((x) => x.nutrientNumber === id)?.value;
        if (typeof v === 'number') return v;
      }
      return null;
    };
    // Energía: 208; algunos de Foundation solo traen la de Atwater (958 general, 957 específica)
    const kcal = n('208', '958', '957');
    const protein = n('203');
    const carbs = n('205');
    const fat = n('204');
    if (kcal === null || protein === null || carbs === null || fat === null) return [];
    const opt = (id: string) => {
      const v = n(id);
      return v === null ? null : round1(v);
    };
    const sodium = n('307');
    return [
      {
        fdcId: String(f.fdcId),
        name: f.description,
        dataType: f.dataType,
        kcal: Math.round(kcal),
        protein: round1(protein),
        carbs: round1(carbs),
        fat: round1(fat),
        fiber: opt('291'),
        sugar: opt('269'),
        sodium: sodium === null ? null : Math.round(sodium),
        portions: (f.foodMeasures ?? [])
          .filter((m) => m.disseminationText && m.gramWeight && m.disseminationText !== 'Quantity not specified')
          .slice(0, 5)
          .map((m) => ({ name: m.disseminationText!.slice(0, 40), g: round1(m.gramWeight!) })),
      },
    ];
  });
}
