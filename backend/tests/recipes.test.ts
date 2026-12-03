import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { recipePerServing } from '../src/lib/foods.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const post = (u: User, body: Record<string, unknown>) => u.agent.post('/api/recipes').send(body);

describe('recetas', () => {
  beforeEach(resetDb);

  it('valores por porción: suma los ingredientes; los opcionales solo de los que los traen', () => {
    const rice = { amount: 200, kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4, sugar: null, sodium: 1 };
    const beans = { amount: 150, kcal: 132, protein: 8.9, carbs: 23.7, fat: 0.5, fiber: null, sugar: null, sodium: 1 };
    expect(recipePerServing([rice, beans], 2)).toEqual({
      kcal: 229,
      protein: 9.4,
      carbs: 46,
      fat: 0.7,
      fiber: 0.4,
      sugar: null,
      sodium: 2,
    });
  });

  it('por ingredientes: copia los valores, calcula la porción, marca recientes y no cambia si el alimento cambia', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    const sauce = (await ana.agent.post('/api/foods').send({ name: 'Hogao', kcal: 80, protein: 1, carbs: 6, fat: 6 }).expect(201)).body
      .food;
    const id = randomUUID();
    const body = {
      id,
      name: 'Arroz con fríjoles',
      mode: 'ingredients',
      servings: 2,
      cookedG: 700,
      tags: ['lunch', 'vegetarian', 'lunch'],
      ingredients: [
        { ref: 'generic:20045', amount: 200, label: '1 taza' },
        { ref: 'generic:16015', amount: 150 },
        { ref: `food:${sauce.id}`, amount: 50 },
      ],
    };
    const r = (await post(ana, body).expect(201)).body.recipe;
    expect(r).toMatchObject({ id, mode: 'ingredients', servings: 2, cookedG: 700, tags: ['lunch', 'vegetarian'], mine: true });
    expect(r.ingredients.map((i: { name: string }) => i.name)).toEqual(['Arroz blanco cocido', 'Fríjoles negros cocidos', 'Hogao']);
    expect(r.ingredients[0]).toMatchObject({ amount: 200, label: '1 taza', kcal: 130 });
    // (260 + 198 + 40) / 2
    expect(r.kcal).toBe(249);
    expect((await post(ana, body).expect(201)).body.recipe.id).toBe(id);
    expect((await ana.agent.get('/api/foods')).body.recent).toEqual(expect.arrayContaining(['generic:20045', `food:${sauce.id}`]));

    // Cambiar el alimento no cambia la receta guardada
    await ana.agent.put(`/api/foods/${sauce.id}`).send({ name: 'Hogao', kcal: 500, protein: 1, carbs: 6, fat: 6 }).expect(200);
    expect((await ana.agent.get(`/api/recipes/${id}`)).body.recipe.kcal).toBe(249);

    // Beto no puede usar el hogao privado de Ana ni ve la receta hasta que se comparte
    const bad = (
      await post(beto, { name: 'X', mode: 'ingredients', servings: 1, ingredients: [{ ref: `food:${sauce.id}`, amount: 10 }] }).expect(400)
    ).body;
    expect(bad.fields).toEqual({ 'ingredients.0.ref': 'RECIPE_INGREDIENT_INVALID' });
    expect((await post(beto, { name: 'X', mode: 'ingredients', servings: 1 }).expect(400)).body.fields).toEqual({
      ingredients: 'RECIPE_INGREDIENTS_REQUIRED',
    });
    await beto.agent.get(`/api/recipes/${id}`).expect(404);
  });

  it('por totales, compartir, solo quien la creó edita y los demás la copian con su copia de los valores', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    expect((await post(ana, { name: 'Sopa', mode: 'totals', servings: 4, kcal: 180 }).expect(400)).body.fields).toEqual({
      protein: 'RECIPE_VALUE_REQUIRED',
      carbs: 'RECIPE_VALUE_REQUIRED',
      fat: 'RECIPE_VALUE_REQUIRED',
    });
    const totals = { name: 'Sopa de la abuela', mode: 'totals', servings: 4, kcal: 180, protein: 12, carbs: 20, fat: 5, shared: true };
    const sopa = (await post(ana, totals).expect(201)).body.recipe;
    expect(sopa).toMatchObject({ kcal: 180, fiber: null, ingredients: [] });

    const sauce = (await ana.agent.post('/api/foods').send({ name: 'Hogao', kcal: 80, protein: 1, carbs: 6, fat: 6 }).expect(201)).body
      .food;
    const mixed = (
      await post(ana, {
        name: 'Huevos pericos',
        mode: 'ingredients',
        servings: 1,
        shared: true,
        ingredients: [
          { ref: 'generic:01123', amount: 100 },
          { ref: `food:${sauce.id}`, amount: 30 },
        ],
      }).expect(201)
    ).body.recipe;

    const list = (await beto.agent.get('/api/recipes').expect(200)).body.recipes;
    expect(list.map((r: { name: string }) => r.name)).toEqual(['Huevos pericos', 'Sopa de la abuela']);
    expect(list[0]).toMatchObject({ mine: false, owner: { nickname: 'ana' } });
    expect((await beto.agent.put(`/api/recipes/${sopa.id}`).send(totals).expect(403)).body.error).toBe('RECIPE_OWNER_ONLY');

    // La copia conserva el hogao (privado de Ana) y se puede editar sin perderlo
    const copy = (await beto.agent.post(`/api/recipes/${mixed.id}/copy`).expect(201)).body.recipe;
    expect(copy).toMatchObject({ name: 'Huevos pericos (de ana)', mine: true, shared: false, kcal: mixed.kcal });
    const edited = (
      await beto.agent
        .put(`/api/recipes/${copy.id}`)
        .send({
          name: copy.name,
          mode: 'ingredients',
          servings: 2,
          ingredients: copy.ingredients.map((i: { ref: string; amount: number }) => ({ ref: i.ref, amount: i.amount })),
        })
        .expect(200)
    ).body.recipe;
    expect(edited.ingredients[1].name).toBe('Hogao');
    expect(edited.kcal).toBe(Math.round(mixed.kcal / 2));

    await ana.agent.delete(`/api/recipes/${mixed.id}`).expect(204);
    await beto.agent.get(`/api/recipes/${copy.id}`).expect(200);
  });
});
