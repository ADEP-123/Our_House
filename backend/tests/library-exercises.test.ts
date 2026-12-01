import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAWN_EXERCISES } from '../src/lib/drawn-exercises.js';
import { EQUIPMENT, MUSCLES } from '../src/lib/exercises.js';
import { LIBRARY_EXERCISES } from '../src/lib/library-exercises.js';

const read = <T>(p: string): T => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')) as T;

interface Row {
  id: string;
  name: { es: string; en: string };
  primary: string[];
  secondary: string[];
  equipment: string[];
  level: string;
  category: string;
  photos: number;
  es: boolean;
  part: number;
}
const front = read<{ imageBase: string; exercises: Row[] }>('../../frontend/public/data/exercise-library.json');
const source = read<{ id: string; instructions: string[] }[]>('../data/library/free-exercise-db.json');
const namesEs = read<Record<string, string>>('../data/library/names-es.json');
const stepsEs = read<Record<string, string[]>>('../data/library/instructions-es.json');

describe('biblioteca de ejercicios (Free Exercise DB)', () => {
  it('la lista del backend está al día con la del frontend (npm run gen:library)', () => {
    expect(LIBRARY_EXERCISES).toEqual(
      front.exercises.map((r) => ({
        id: r.id,
        name: r.name,
        primary: r.primary,
        secondary: r.secondary,
        equipment: r.equipment,
      })),
    );
  });

  it('todos tienen nombre en español, músculos y equipo válidos, y ids que no chocan con los dibujados', () => {
    expect(LIBRARY_EXERCISES).toHaveLength(source.length);
    expect(Object.keys(namesEs).sort()).toEqual(source.map((s) => s.id).sort());
    const ids = new Set(LIBRARY_EXERCISES.map((e) => e.id));
    expect(ids.size).toBe(LIBRARY_EXERCISES.length);
    for (const d of DRAWN_EXERCISES) expect(ids.has(d.id)).toBe(false);
    for (const e of LIBRARY_EXERCISES) {
      expect(e.name.es.trim()).not.toBe('');
      expect(e.primary.length).toBeGreaterThan(0);
      for (const m of [...e.primary, ...e.secondary]) expect(MUSCLES).toContain(m);
      for (const q of e.equipment) expect(EQUIPMENT).toContain(q);
      expect(e.secondary.filter((m) => e.primary.includes(m))).toEqual([]);
    }
    // Sin nombres repetidos en español (la búsqueda y la lista se vuelven confusas)
    expect(new Set(LIBRARY_EXERCISES.map((e) => e.name.es.toLowerCase())).size).toBe(LIBRARY_EXERCISES.length);
  });

  it('las instrucciones en español son de ejercicios que existen y cada parte tiene las suyas', () => {
    expect(Object.keys(stepsEs).length).toBeGreaterThanOrEqual(200);
    const parts = new Map<number, Record<string, { en: string[]; es?: string[] }>>();
    for (const r of front.exercises) {
      if (!parts.has(r.part)) parts.set(r.part, read(`../../frontend/public/data/exercise-library-steps-${r.part}.json`));
      const steps = parts.get(r.part)![r.id];
      expect(steps, r.id).toBeDefined();
      expect(steps!.en.length, r.id).toBeGreaterThan(0);
      expect(r.es).toBe(!!stepsEs[r.id]);
      expect(['strength', 'stretching', 'plyometrics', 'powerlifting', 'olympic', 'strongman', 'cardio']).toContain(r.category);
      if (r.es) {
        expect(steps!.es).toEqual(stepsEs[r.id]);
        expect(steps!.es!.every((s) => s.trim().length > 0)).toBe(true);
      }
    }
    expect(front.imageBase).toMatch(/^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/[0-9a-f]{40}\/exercises\/$/);
  });
});
