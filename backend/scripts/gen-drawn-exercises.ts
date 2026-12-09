/**
 * Genera src/lib/drawn-exercises.ts con los ejercicios dibujados del frontend (id, nombres, músculos y equipo),
 * para que la API los conozca (dibujo de referencia de los ejercicios propios y, después, el plan semanal).
 * Correr después de agregar o cambiar un ejercicio dibujado: npm run gen:exercises
 * La prueba tests/drawn-exercises-sync.test.ts avisa si quedó desactualizado.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXERCISES } from '../../frontend/src/app/features/wellness/exercises/exercise-catalog.js';

const rows = EXERCISES.map((e) => ({
  id: e.id,
  name: e.name,
  primary: e.primary,
  secondary: e.secondary,
  equipment: e.equipment,
}));

const out = `// Generado por scripts/gen-drawn-exercises.ts desde el catálogo del frontend. No editar a mano.
import type { DrawnExercise } from './exercises.js';

export const DRAWN_EXERCISES: DrawnExercise[] = [
${rows.map((r) => `  ${JSON.stringify(r)},`).join('\n')}
];
`;
writeFileSync(fileURLToPath(new URL('../src/lib/drawn-exercises.ts', import.meta.url)), out);
console.log(`${rows.length} ejercicios dibujados`);
