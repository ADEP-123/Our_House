import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingAmount, weekStart } from '../src/lib/foods.js';
import { todayIn } from '../src/lib/recurrence.js';
import { createUser, resetDb, setupFamily, type User } from './helpers.js';

const today = () => todayIn('UTC');

/** Ajiaco: 4 porciones, 1600 g cocinado; (400 × 1,30 + 200 × 1,32) / 4 = 196 kcal por porción */
async function ajiaco(u: User) {
  const res = await u.agent
    .post('/api/recipes')
    .send({
      name: 'Ajiaco',
      mode: 'ingredients',
      servings: 4,
      cookedG: 1600,
      shared: false,
      ingredients: [
        { ref: 'generic:20045', amount: 400 },
        { ref: 'generic:16015', amount: 200 },
      ],
    })
    .expect(201);
  return res.body.recipe as { id: string; kcal: number };
}

describe('menú semanal familiar', () => {
  beforeEach(resetDb);

  it('cálculos: lunes de la semana y cantidades de compra redondeadas hacia arriba en cada sistema', () => {
    expect(weekStart('2026-12-02')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(shoppingAmount(203, 'g', 'metric')).toEqual({ amount: 210, unit: 'g' });
    expect(shoppingAmount(1250, 'g', 'metric')).toEqual({ amount: 1.3, unit: 'kg' });
    expect(shoppingAmount(1000, 'ml', 'metric')).toEqual({ amount: 1, unit: 'l' });
    expect(shoppingAmount(100, 'g', 'imperial')).toEqual({ amount: 4, unit: 'oz' });
    expect(shoppingAmount(1000, 'g', 'imperial')).toEqual({ amount: 2.3, unit: 'lb' });
    expect(shoppingAmount(250, 'ml', 'imperial')).toEqual({ amount: 8.5, unit: 'fl oz' });
  });

  it('platos, quién come, copiar el día a mi registro y permisos', async () => {
    const { familyId, users } = await setupFamily(['ana', 'beto', 'carla']);
    const [ana, beto, carla] = [users.ana!, users.beto!, users.carla!];
    const zoe = await createUser('zoe');
    const recipe = await ajiaco(ana);
    const menu = `/api/families/${familyId}/menu`;
    const [lunch, pizza, salad] = [randomUUID(), randomUUID(), randomUUID()];

    await ana.agent.put(`${menu}/items/${lunch}`).send({ date: today(), meal: 'lunch', recipeId: recipe.id }).expect(200);
    await ana.agent.put(`${menu}/items/${pizza}`).send({ date: today(), meal: 'dinner', name: 'Pizza', kcal: 800 }).expect(200);
    await beto.agent.put(`${menu}/items/${salad}`).send({ date: today(), meal: 'snack', name: 'Ensalada' }).expect(200);
    expect((await ana.agent.put(`${menu}/items/${randomUUID()}`).send({ date: today(), meal: 'lunch' }).expect(400)).body.fields).toEqual({
      name: 'MENU_NAME_REQUIRED',
    });
    // Beto no ve la receta privada de Ana: no puede ponerla en el menú
    expect(
      (await beto.agent.put(`${menu}/items/${randomUUID()}`).send({ date: today(), meal: 'lunch', recipeId: recipe.id }).expect(400)).body
        .fields,
    ).toEqual({ recipeId: 'MENU_RECIPE_INVALID' });

    await carla.agent.put(`${menu}/items/${lunch}/eats`).send({ eats: false }).expect(200);
    const week = (await beto.agent.put(`${menu}/items/${pizza}/eats`).send({ eats: false }).expect(200)).body;
    expect(week.start).toBe(weekStart(today()));
    expect(week.members).toHaveLength(3);
    const byId = Object.fromEntries(week.items.map((i: { id: string }) => [i.id, i]));
    expect(byId[lunch]).toMatchObject({ name: 'Ajiaco', kcal: 196, servings: 4, ingredients: 2, eaters: [ana.user.id, beto.user.id] });
    expect(byId[pizza]).toMatchObject({ kcal: 800, eaters: [ana.user.id, carla.user.id] });

    // Beto copia su día: el ajiaco (1 porción); la pizza no (no la come); la ensalada no tiene kcal
    expect((await beto.agent.post(`${menu}/copy`).send({ date: today() }).expect(200)).body).toEqual({ added: 1, skipped: 1 });
    await beto.agent.post(`${menu}/copy`).send({ date: today() }).expect(200);
    const day = (await beto.agent.get(`/api/nutrition/days/${today()}`)).body;
    expect(day.entries).toEqual([
      expect.objectContaining({ kind: 'recipe', ref: `recipe:${recipe.id}`, meal: 'lunch', unit: 'serving', kcal: 196 }),
    ]);

    // Fuera del grupo no se ve; un id de otro grupo no se pisa
    await zoe.agent.get(menu).expect(404);
    const other = (await zoe.agent.post('/api/families').send({ name: 'Otra' }).expect(201)).body.family.id;
    await zoe.agent.put(`/api/families/${other}/menu/items/${lunch}`).send({ date: today(), meal: 'lunch', name: 'X' }).expect(409);

    expect((await ana.agent.delete(`${menu}/items/${salad}`).expect(200)).body.items).toHaveLength(2);
  });

  it('lista de compras: ingredientes según cuántos comen, a una lista nueva y luego sumando a la misma', async () => {
    const { familyId, users } = await setupFamily(['ana', 'beto', 'carla']);
    const [ana, carla] = [users.ana!, users.carla!];
    const recipe = await ajiaco(ana);
    const menu = `/api/families/${familyId}/menu`;
    const id = randomUUID();
    await ana.agent.put(`${menu}/items/${id}`).send({ date: today(), meal: 'lunch', recipeId: recipe.id }).expect(200);
    await carla.agent.put(`${menu}/items/${id}/eats`).send({ eats: false }).expect(200);

    // 2 de 4 porciones: la mitad
    const range = { from: weekStart(today()), to: today() };
    const preview = (await ana.agent.get(`${menu}/shopping`).query(range).expect(200)).body;
    expect(preview.lines).toEqual([
      { key: 'generic:20045', name: 'Arroz blanco cocido', amount: 200, unit: 'g' },
      { key: 'generic:16015', name: 'Fríjoles negros cocidos', amount: 100, unit: 'g' },
    ]);

    const first = (
      await ana.agent
        .post(`${menu}/shopping`)
        .send({ ...range, listName: 'Compras del menú' })
        .expect(200)
    ).body;
    expect(first).toMatchObject({ added: 2, updated: 0 });
    const again = (
      await ana.agent
        .post(`${menu}/shopping`)
        .send({ ...range, listId: first.listId, skip: ['generic:16015'] })
        .expect(200)
    ).body;
    expect(again).toMatchObject({ listId: first.listId, added: 0, updated: 1 });
    const items = (await ana.agent.get(`/api/lists/${first.listId}`).expect(200)).body.list.items;
    expect(items.map((i: { text: string; amount: number; unit: string }) => [i.text, Number(i.amount), i.unit])).toEqual(
      expect.arrayContaining([
        ['Arroz blanco cocido', 400, 'g'],
        ['Fríjoles negros cocidos', 100, 'g'],
      ]),
    );
    expect((await ana.agent.get(menu)).body.lists).toEqual([{ id: first.listId, name: 'Compras del menú' }]);
    // Sin nada elegido no se crea nada
    await ana.agent
      .post(`${menu}/shopping`)
      .send({ ...range, listId: first.listId, skip: ['generic:20045', 'generic:16015'] })
      .expect(400);
  });

  it('comida familiar: quien cocinó avisa y cada uno anota cuánto comió (o que no comió)', async () => {
    const { users } = await setupFamily(['ana', 'beto', 'carla']);
    const [ana, beto, carla] = [users.ana!, users.beto!, users.carla!];
    const zoe = await createUser('zoe');
    const recipe = await ajiaco(ana);
    const share = (to: string[]) => ana.agent.post('/api/nutrition/shares').send({ date: today(), meal: 'lunch', recipeId: recipe.id, to });

    expect((await share([zoe.user.id]).expect(400)).body.fields).toEqual({ to: 'NUTRITION_SHARE_PEOPLE' });
    await share([beto.user.id, carla.user.id]).expect(204);
    await share([beto.user.id]).expect(204);

    const day = (await beto.agent.get(`/api/nutrition/days/${today()}`)).body;
    expect(day.companions.map((c: { nickname: string }) => c.nickname)).toEqual(['ana', 'carla']);
    expect(day.shares).toEqual([
      {
        id: expect.any(String),
        from: 'ana',
        meal: 'lunch',
        recipe: expect.objectContaining({ name: 'Ajiaco', servings: 4, cookedG: 1600 }),
      },
    ]);
    const shareId = day.shares[0].id;
    await carla.agent.post(`/api/nutrition/shares/${shareId}`).send({ skip: true }).expect(404);

    // 250 g de 1600 g para 4 porciones = 0,625 porción
    const after = (await beto.agent.post(`/api/nutrition/shares/${shareId}`).send({ amount: 250, unit: 'g' }).expect(200)).body;
    expect(after.shares).toEqual([]);
    expect(after.entries).toEqual([
      expect.objectContaining({ id: shareId, name: 'Ajiaco', amount: 250, unit: 'g', kcal: 123, meal: 'lunch' }),
    ]);

    const carlaShare = (await carla.agent.get(`/api/nutrition/days/${today()}`)).body.shares[0].id;
    const skipped = (await carla.agent.post(`/api/nutrition/shares/${carlaShare}`).send({ skip: true }).expect(200)).body;
    expect(skipped).toMatchObject({ shares: [], entries: [] });
  });
});
