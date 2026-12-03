/**
 * Genera los alimentos genéricos de Bienestar (USDA SR28, dominio público):
 *  - frontend/public/data/generic-foods.json: la lista para buscar sin conexión
 *  - src/lib/generic-foods.ts: lo mismo para la API (recetas y favoritos)
 *
 * Entrada: data/foods/generic-foods.json, con los ~300 elegidos, sus nombres y porciones traducidos y los valores por
 * 100 g tomados de los archivos ASCII de SR28 (ver "source" en el archivo).
 *
 * Correr después de cambiar el archivo: npm run gen:foods
 * La prueba tests/foods.test.ts avisa si quedó desactualizado.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const { foods } = JSON.parse(readFileSync(here('../data/foods/generic-foods.json'), 'utf8')) as { foods: unknown[] };

writeFileSync(here('../../frontend/public/data/generic-foods.json'), JSON.stringify({ foods }));
writeFileSync(
  here('../src/lib/generic-foods.ts'),
  `// Generado por scripts/gen-foods.ts (npm run gen:foods). No editar a mano.
import type { GenericFood } from './foods.js';

export const GENERIC_FOODS: GenericFood[] = ${JSON.stringify(foods)};
`,
);
console.log(`${foods.length} alimentos genéricos`);
