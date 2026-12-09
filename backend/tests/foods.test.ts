import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { foodWarnings, per100, scaleNutrients, type GenericFood } from '../src/lib/foods.js';
import { GENERIC_FOODS } from '../src/lib/generic-foods.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const apple = { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, fiber: 2.4, sugar: 10.4, sodium: 1 };
const body = (over: Record<string, unknown> = {}) => ({ name: 'Arepa de la casa', ...apple, ...over });
const create = (u: User, b: Record<string, unknown>) => u.agent.post('/api/foods').send(b);

describe('alimentos genéricos (USDA SR28)', () => {
  it('lo generado está al día (npm run gen:foods) y la copia del frontend es exacta', () => {
    const data = JSON.parse(read('../data/foods/generic-foods.json')) as { foods: GenericFood[] };
    expect(GENERIC_FOODS).toEqual(data.foods);
    expect(JSON.parse(read('../../frontend/public/data/generic-foods.json'))).toEqual({ foods: data.foods });
    expect(read('../../frontend/src/app/features/wellness/nutrition/food-calc.ts')).toBe(read('../src/lib/foods.ts'));
  });

  it('ids únicos de 5 dígitos, nombres en los dos idiomas sin repetir y valores completos', () => {
    expect(GENERIC_FOODS.length).toBeGreaterThan(280);
    expect(new Set(GENERIC_FOODS.map((f) => f.id)).size).toBe(GENERIC_FOODS.length);
    expect(new Set(GENERIC_FOODS.map((f) => f.name.es)).size).toBe(GENERIC_FOODS.length);
    for (const f of GENERIC_FOODS) {
      expect(f.id).toMatch(/^\d{5}$/);
      expect(f.name.es && f.name.en).toBeTruthy();
      expect([f.kcal, f.protein, f.carbs, f.fat].every((v) => typeof v === 'number' && v >= 0)).toBe(true);
      for (const p of f.portions) expect(p.g).toBeGreaterThan(0);
    }
  });
});

describe('cálculos de alimentos', () => {
  it('porción, desde la etiqueta y avisos de calidad', () => {
    expect(scaleNutrients(apple, 182)).toEqual({ kcal: 95, protein: 0.5, carbs: 25.1, fat: 0.4, fiber: 4.4, sugar: 18.9, sodium: 2 });
    // Etiqueta: 30 g (2 galletas) con 140 kcal → 467 por 100 g
    expect(per100({ kcal: 140, protein: 2, carbs: 20, fat: 6, fiber: null, sugar: 9, sodium: 95 }, 30)).toEqual({
      kcal: 467,
      protein: 6.7,
      carbs: 66.7,
      fat: 20,
      fiber: null,
      sugar: 30,
      sodium: 317,
    });
    expect(foodWarnings(apple)).toEqual([]);
    expect(foodWarnings({ ...apple, kcal: 300 })).toEqual(['kcal_mismatch']);
    expect(foodWarnings({ ...apple, sugar: 20 })).toEqual(['sugar_over_carbs']);
    expect(foodWarnings({ kcal: 860, protein: 50, carbs: 30, fat: 60, fiber: null, sugar: null, sodium: null })).toEqual([
      'macros_over_100',
    ]);
  });
});

describe('API de alimentos', () => {
  beforeEach(resetDb);
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('crear, compartir con el grupo, solo quien lo creó edita y reenviar no duplica', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const id = randomUUID();
    const portions = [{ name: '1 unidad', g: 98 }];
    const food = (await create(ana, body({ id, portions, brand: '  ' })).expect(201)).body.food;
    expect(food).toMatchObject({ id, name: 'Arepa de la casa', brand: null, basis: 'g', kcal: 52, portions, source: 'manual', mine: true });
    expect((await create(ana, body({ id })).expect(201)).body.food.id).toBe(id);

    // Privado: beto no lo ve hasta que se comparte
    expect((await beto.agent.get('/api/foods')).body.foods).toEqual([]);
    await beto.agent.get(`/api/foods/${id}`).expect(404);
    await ana.agent
      .put(`/api/foods/${id}`)
      .send(body({ shared: true, portions }))
      .expect(200);
    const list = (await beto.agent.get('/api/foods').expect(200)).body;
    expect(list.foods).toHaveLength(1);
    expect(list.foods[0]).toMatchObject({ id, mine: false, owner: { nickname: 'ana' } });
    expect(list.usda).toBe(false);
    expect((await beto.agent.put(`/api/foods/${id}`).send(body()).expect(403)).body.error).toBe('FOOD_OWNER_ONLY');
    await beto.agent.delete(`/api/foods/${id}`).expect(403);

    const bad = (await create(ana, body({ kcal: 950, portions: [{ name: '', g: 0 }] })).expect(400)).body;
    expect(bad.fields).toMatchObject({ kcal: 'FOOD_VALUE_INVALID', 'portions.0.name': 'FOOD_PORTION_INVALID' });
  });

  it('lo de Open Food Facts o USDA se guarda una vez por persona', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const off = body({ name: 'Galletas', source: 'off', sourceRef: '7702011000000', barcode: '7702011000000', nutriscore: 'd', nova: 4 });
    const a = (await create(ana, off).expect(201)).body.food;
    expect(a).toMatchObject({ source: 'off', sourceRef: '7702011000000', nutriscore: 'd', nova: 4 });
    expect((await create(ana, { ...off, id: randomUUID() }).expect(201)).body.food.id).toBe(a.id);
    expect((await create(ana, body({ source: 'usda' })).expect(400)).body.fields).toEqual({ sourceRef: 'FOOD_SOURCE_REF_REQUIRED' });
  });

  it('favoritos de genéricos y propios; al borrar el alimento se va de favoritos', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const id = (await create(ana, body()).expect(201)).body.food.id;
    const fav = (ref: string, on: boolean) => ana.agent.put('/api/foods/favorites').send({ ref, on });
    expect((await fav('generic:09003', true).expect(200)).body.favorites).toEqual(['generic:09003']);
    expect((await fav(`food:${id}`, true).expect(200)).body.favorites).toEqual(['generic:09003', `food:${id}`]);
    await fav('generic:99999', true).expect(404);
    await fav(`food:${randomUUID()}`, true).expect(404);
    expect((await fav('generic:09003', false).expect(200)).body.favorites).toEqual([`food:${id}`]);
    await ana.agent.delete(`/api/foods/${id}`).expect(204);
    expect((await ana.agent.get('/api/foods')).body.favorites).toEqual([]);
  });

  it('USDA: sin llave no está; con llave trae valores por 100 g y porciones', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    expect((await ana.agent.get('/api/foods/usda?q=rice').expect(503)).body.error).toBe('FOOD_USDA_UNAVAILABLE');

    vi.spyOn(env, 'fdcApiKey', 'get').mockReturnValue('key');
    const fetchMock = vi.fn(async () =>
      Response.json({
        foods: [
          {
            fdcId: 168878,
            description: 'Rice, white, long-grain, regular, enriched, cooked',
            dataType: 'SR Legacy',
            foodNutrients: [
              { nutrientNumber: '208', value: 130 },
              { nutrientNumber: '203', value: 2.69 },
              { nutrientNumber: '204', value: 0.28 },
              { nutrientNumber: '205', value: 28.17 },
              { nutrientNumber: '291', value: 0.4 },
              { nutrientNumber: '307', value: 1 },
            ],
            foodMeasures: [
              { disseminationText: '1 cup', gramWeight: 158 },
              { disseminationText: 'Quantity not specified', gramWeight: 1 },
            ],
          },
          // Sin macros: se descarta
          { fdcId: 1, description: 'Water', dataType: 'SR Legacy', foodNutrients: [{ nutrientNumber: '208', value: 0 }] },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect((await ana.agent.get('/api/foods/usda?q=a').expect(400)).body.error).toBe('FOOD_QUERY_INVALID');
    const { results } = (await ana.agent.get('/api/foods/usda?q=rice').expect(200)).body;
    expect(results).toEqual([
      {
        fdcId: '168878',
        name: 'Rice, white, long-grain, regular, enriched, cooked',
        dataType: 'SR Legacy',
        kcal: 130,
        protein: 2.7,
        carbs: 28.2,
        fat: 0.3,
        fiber: 0.4,
        sugar: null,
        sodium: 1,
        portions: [{ name: '1 cup', g: 158 }],
      },
    ]);
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get('api_key')).toBe('key');
    expect(url.searchParams.get('dataType')).toBe('Foundation,SR Legacy,Survey (FNDDS)');

    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect((await ana.agent.get('/api/foods/usda?q=rice').expect(502)).body.error).toBe('FOOD_USDA_FAILED');
  });
});
