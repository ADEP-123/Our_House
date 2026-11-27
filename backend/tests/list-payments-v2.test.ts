import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createList, resetDb, setupFamily, type User } from './helpers.js';

type Body = Record<string, unknown>;
type Movement = { description: string; amount: number; kind: string };

describe('registrar pago con varios artículos', () => {
  beforeEach(resetDb);

  async function setup() {
    const { familyId, users } = await setupFamily(['ana', 'beto']);
    const ana = users.ana!;
    const cats = Object.fromEntries(
      ((await ana.agent.get(`/api/families/${familyId}/categories`)).body.categories as { id: string; name: string }[]).map((c) => [c.name, c.id]),
    );
    const nu = (await ana.agent.post(`/api/families/${familyId}/accounts`).send({ kind: 'bank', name: 'Nu', prefix: 'T' }).expect(201)).body.account as { id: string };
    const super_ = await createList(ana, familyId, { name: 'Súper', type: 'shopping' });
    const farmacia = await createList(ana, familyId, { name: 'Farmacia', type: 'shopping' });
    const add = async (listId: string, text: string, body: Body = {}) =>
      (await ana.agent.post(`/api/lists/${listId}/items`).send({ text, ...body }).expect(201)).body.item as { id: string };
    const buy = (listId: string, itemId: string, spent: number | null, body: Body = {}) =>
      ana.agent.post(`/api/lists/${listId}/items/${itemId}/purchases`).send({ id: randomUUID(), spent, ...body }).expect(200);
    const pending = async (listId = super_.id, user: User = ana) => (await user.agent.get(`/api/lists/${listId}/payments`).expect(200)).body;
    const pay = (body: Body, listId = super_.id) =>
      ana.agent.post(`/api/lists/${listId}/payments`).send({ accountId: nu.id, categoryId: cats['Alimentación'], ...body });
    const movements = async () =>
      ((await ana.agent.get(`/api/accounts/${nu.id}/movements`)).body.movements as Movement[]).filter((m) => m.kind === 'out');
    const item = async (listId: string, id: string) =>
      ((await ana.agent.get(`/api/lists/${listId}`)).body.list.items as { id: string; completedAt: string | null; spent: number | null }[]).find((i) => i.id === id)!;
    return { familyId, users, ana, cats, nu, super_, farmacia, add, buy, pending, pay, movements, item };
  }

  it('solo los artículos elegidos, con el total del recibo y adicionales; la diferencia no se reparte', async () => {
    const { super_, add, buy, pending, pay, movements } = await setup();
    const leche = await add(super_.id, 'Leche');
    const pan = await add(super_.id, 'Pan');
    await buy(super_.id, leche.id, 3);
    await buy(super_.id, pan.id, 2);

    const paid = (
      await pay({ items: [{ id: leche.id }], extras: [{ label: 'Bolsas', amount: 0.5 }], total: 4 }).expect(201)
    ).body;
    expect(paid).toMatchObject({ amount: 4, items: 1 });
    const [m] = await movements();
    expect(m).toMatchObject({ amount: 4, description: 'Súper · 1 artículo + Bolsas' });

    // El pan sigue por registrar
    const after = await pending();
    expect(after.items.map((i: { id: string }) => i.id)).toEqual([pan.id]);
    expect(after.total).toBe(2);
  });

  it('incluye artículos sin precio y por comprar (quedan comprados) y de otras listas', async () => {
    const { super_, farmacia, add, buy, pending, pay, movements, item } = await setup();
    const arroz = await add(super_.id, 'Arroz');
    const huevos = await add(super_.id, 'Huevos');
    const jabon = await add(super_.id, 'Jabón');
    const vitaminas = await add(farmacia.id, 'Vitaminas');
    await buy(super_.id, arroz.id, null); // comprado sin precio

    const before = await pending();
    expect(before.unpriced.map((i: { id: string }) => i.id)).toEqual([arroz.id]);
    expect(before.toBuy.map((i: { id: string }) => i.id)).toEqual([huevos.id, jabon.id]);
    expect(before.otherLists.map((l: { name: string }) => l.name)).toEqual(['Farmacia']);

    const paid = (
      await pay({
        items: [{ id: arroz.id }, { id: huevos.id, price: 5 }, { id: vitaminas.id }],
        extras: [{ label: 'Impuestos', amount: 1.2 }],
        total: 20,
      }).expect(201)
    ).body;
    expect(paid).toMatchObject({ amount: 20, items: 3 });
    expect((await movements())[0]!.description).toBe('Súper + Farmacia · 3 artículos + Impuestos');

    expect((await item(super_.id, huevos.id)).completedAt).not.toBeNull();
    expect((await item(super_.id, huevos.id)).spent).toBe(5);
    expect((await item(farmacia.id, vitaminas.id)).completedAt).not.toBeNull();
    const after = await pending();
    expect(after.unpriced).toEqual([]);
    expect(after.toBuy.map((i: { id: string }) => i.id)).toEqual([jabon.id]);
    // El pago aparece también en la otra lista
    expect((await pending(farmacia.id)).recent[0]).toMatchObject({ amount: 20, items: 3 });
  });

  it('desmarcar en la otra lista descuenta del movimiento', async () => {
    const { super_, farmacia, add, buy, pay, movements, ana } = await setup();
    const pan = await add(super_.id, 'Pan');
    const crema = await add(farmacia.id, 'Crema');
    await buy(super_.id, pan.id, 2);
    await buy(farmacia.id, crema.id, 6);
    await pay({ items: [{ id: pan.id }, { id: crema.id }] }).expect(201);
    expect((await movements())[0]!.amount).toBe(8);
    await ana.agent.put(`/api/lists/${farmacia.id}/items/${crema.id}/completed`).send({ completed: false }).expect(200);
    expect((await movements())[0]!.amount).toBe(2);
  });

  it('valida: otro grupo, sin nada, adicionales inválidos, sin poder marcar', async () => {
    const { super_, add, buy, pay, users } = await setup();
    const pan = await add(super_.id, 'Pan');
    await buy(super_.id, pan.id, 2);
    const other = await setupFamily(['caro']);
    const ajena = await createList(other.users.caro!, other.familyId, { type: 'shopping' });
    const queso = (await other.users.caro!.agent.post(`/api/lists/${ajena.id}/items`).send({ text: 'Queso' }).expect(201)).body.item;
    expect((await pay({ items: [{ id: queso.id }] }).expect(400)).body.error).toBe('PAYMENT_ITEM_NOT_FOUND');
    expect((await pay({ items: [] }).expect(400)).body.error).toBe('PAYMENT_NOTHING_PENDING');
    await pay({ items: [{ id: pan.id }], extras: [{ label: '', amount: 1 }] }).expect(400);
    await pay({ items: [{ id: pan.id }], extras: [{ label: 'Bolsas', amount: 0 }] }).expect(400);
    // "No registrar" con artículos elegidos: se dan por pagados sin movimiento
    await users.ana!.agent.post(`/api/lists/${super_.id}/payments`).send({ accountId: null, items: [{ id: pan.id }] }).expect(201);
  });
});
