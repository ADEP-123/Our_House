/**
 * Genera la biblioteca de ejercicios de Free Exercise DB (dominio público, Unlicense) para Bienestar:
 *  - frontend/public/data/exercise-library.json: la lista (nombres, músculos, equipo, nivel, fotos)
 *  - frontend/public/data/exercise-library-steps-N.json: las instrucciones, en partes (se cargan al abrir una ficha)
 *  - src/lib/library-exercises.ts: lo que la API necesita saber (id, nombres, músculos y equipo)
 *
 * Entradas (en data/library/):
 *  - free-exercise-db.json: copia fija de dist/exercises.json en el commit SOURCE_COMMIT
 *  - names-es.json: id → nombre en español (todos)
 *  - instructions-es.json: id → pasos en español (los ~200 más usados; el resto queda en inglés)
 *  - instructions-en-extra.json: pasos en inglés para los que la fuente trae vacíos
 *
 * Correr después de cambiar una traducción: npm run gen:library
 * La prueba tests/library-exercises.test.ts avisa si quedó desactualizado.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EQUIPMENT, MUSCLES, type EquipmentId, type Muscle } from '../src/lib/exercises.js';

export const SOURCE_COMMIT = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5';
const IMAGE_BASE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${SOURCE_COMMIT}/exercises/`;
/** Ejercicios por archivo de instrucciones */
const STEPS_CHUNK = 110;

interface Upstream {
  id: string;
  name: string;
  force: string | null;
  level: 'beginner' | 'intermediate' | 'expert';
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
}

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(here(p), 'utf8')) as T;

/** Músculos de Free Exercise DB → los 15 grupos de la app */
const MUSCLE_MAP: Record<string, Muscle> = {
  abdominals: 'abs',
  abductors: 'glutes',
  adductors: 'adductors',
  biceps: 'biceps',
  calves: 'calves',
  chest: 'chest',
  forearms: 'forearms',
  glutes: 'glutes',
  hamstrings: 'hamstrings',
  lats: 'lats',
  'lower back': 'lower_back',
  'middle back': 'lats',
  neck: 'traps',
  quadriceps: 'quads',
  shoulders: 'shoulders',
  traps: 'traps',
  triceps: 'triceps',
};

/** Equipo de Free Exercise DB → el de la app (null = sin equipo; "other", balones y rodillo quedan sin etiqueta) */
const EQUIPMENT_MAP: Record<string, EquipmentId | null> = {
  barbell: 'barbell',
  'e-z curl bar': 'barbell',
  dumbbell: 'dumbbell',
  'body only': 'bodyweight',
  cable: 'cable',
  machine: 'machine',
  bands: 'band',
  kettlebells: 'kettlebell',
  'medicine ball': null,
  'exercise ball': null,
  'foam roll': null,
  other: null,
};

/** Categorías de Free Exercise DB → ids cortos (los textos están en wellness.library.categories) */
const CATEGORY_MAP: Record<string, string> = {
  strength: 'strength',
  stretching: 'stretching',
  plyometrics: 'plyometrics',
  powerlifting: 'powerlifting',
  'olympic weightlifting': 'olympic',
  strongman: 'strongman',
  cardio: 'cardio',
};

function fail(msg: string): never {
  throw new Error(msg);
}

const OBLIQUES = /oblique|twist|side bend|side bridge|side plank|wood ?chop|windmill|side jackknife|pallof|judo flip|landmine 180/i;
const BENCH = /\bbench\b/i;
const PULLUP_BAR = /pull-?ups?\b|chin-?ups?\b|\bchins?\b|hanging|muscle up|scapular pull/i;

function muscles(list: string[]): Muscle[] {
  return [...new Set(list.map((m) => MUSCLE_MAP[m]).filter((m): m is Muscle => !!m))];
}

function equipmentOf(x: Upstream): EquipmentId[] {
  const out = new Set<EquipmentId>();
  if (x.equipment === null) out.add('bodyweight');
  else {
    if (!(x.equipment in EQUIPMENT_MAP)) throw new Error(`Equipo desconocido: ${x.equipment}`);
    const e = EQUIPMENT_MAP[x.equipment];
    if (e) out.add(e);
  }
  // La fuente no marca el banco ni la barra de dominadas: se deducen del nombre y del primer paso
  const text = `${x.name} ${x.instructions[0] ?? ''}`;
  if (BENCH.test(text)) out.add('bench');
  if (PULLUP_BAR.test(x.name)) out.add('pullup_bar');
  return EQUIPMENT.filter((e) => out.has(e));
}

const src = read<Upstream[]>('../data/library/free-exercise-db.json');
const namesEs = read<Record<string, string>>('../data/library/names-es.json');
const stepsEs = read<Record<string, string[]>>('../data/library/instructions-es.json');
/** Pasos en inglés para los que la fuente trae vacíos */
const stepsEnExtra = read<Record<string, string[]>>('../data/library/instructions-en-extra.json');

for (const id of Object.keys(namesEs)) if (!src.some((x) => x.id === id)) throw new Error(`Nombre de más: ${id}`);
for (const id of Object.keys(stepsEs)) if (!src.some((x) => x.id === id)) throw new Error(`Pasos de más: ${id}`);
for (const x of src)
  x.images.forEach((img, n) => {
    if (img !== `${x.id}/${n}.jpg`) throw new Error(`Foto con otra ruta: ${img}`);
  });

const sorted = [...src].sort((a, b) => a.id.localeCompare(b.id));
const rows = sorted.map((x, i) => {
  const es = namesEs[x.id];
  if (!es) throw new Error(`Falta el nombre en español: ${x.id}`);
  const primary = muscles(x.primaryMuscles);
  let secondary = muscles(x.secondaryMuscles).filter((m) => !primary.includes(m));
  if (OBLIQUES.test(x.name)) {
    if (primary.includes('abs')) primary.push('obliques');
    else if (!primary.includes('obliques')) secondary = [...secondary, 'obliques'];
  }
  return {
    id: x.id,
    name: { es, en: x.name.trim() },
    primary: MUSCLES.filter((m) => primary.includes(m)),
    secondary: MUSCLES.filter((m) => secondary.includes(m) && !primary.includes(m)),
    equipment: equipmentOf(x),
    category: CATEGORY_MAP[x.category] ?? fail(`Categoría desconocida: ${x.category}`),
    level: x.level,
    /** Fotos en imageBase/<id>/<n>.jpg (inicio y final; 3 ejercicios no tienen) */
    photos: x.images.length,
    /** Si tiene instrucciones en español */
    es: !!stepsEs[x.id],
    /** Parte del archivo de instrucciones */
    part: Math.floor(i / STEPS_CHUNK),
  };
});

const out = here('../../frontend/public/data/');
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}exercise-library.json`,
  JSON.stringify({
    source: `free-exercise-db@${SOURCE_COMMIT.slice(0, 7)}`,
    imageBase: IMAGE_BASE,
    exercises: rows,
  }),
);

const parts = Math.ceil(rows.length / STEPS_CHUNK);
for (let p = 0; p < parts; p++) {
  const chunk: Record<string, { en: string[]; es?: string[] }> = {};
  for (const x of sorted.slice(p * STEPS_CHUNK, (p + 1) * STEPS_CHUNK)) {
    const es = stepsEs[x.id];
    const en = x.instructions.length ? x.instructions : (stepsEnExtra[x.id] ?? []);
    chunk[x.id] = {
      en: en.map((s) => s.replace(/\s*li>\s*$/, '').trim()),
      ...(es ? { es } : {}),
    };
  }
  writeFileSync(`${out}exercise-library-steps-${p}.json`, JSON.stringify(chunk));
}

const lib = `// Generado por scripts/gen-library.ts desde data/library (Free Exercise DB). No editar a mano.
import type { LibraryExercise } from './exercises.js';

export const LIBRARY_EXERCISES: LibraryExercise[] = [
${rows
  .map((r) => `  ${JSON.stringify({ id: r.id, name: r.name, primary: r.primary, secondary: r.secondary, equipment: r.equipment })},`)
  .join('\n')}
];
`;
writeFileSync(here('../src/lib/library-exercises.ts'), lib);
console.log(`${rows.length} ejercicios de biblioteca, ${Object.keys(stepsEs).length} con pasos en español, ${parts} partes`);
