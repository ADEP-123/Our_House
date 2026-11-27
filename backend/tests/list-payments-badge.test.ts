import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createList, resetDb, setupFamily } from './helpers.js';

describe('aviso de pagos por registrar en la lista de listas', () => {
  beforeEach(resetDb);

  it('solo en listas de compras con algo por registrar, y solo para quien puede registrarlo', async () => {
    const { familyId, users } = await setupFamily(['ana', 'beto'], ['beto']);
    const ana = users.ana!;
    const super_ = await createList(ana, familyId, { name: 'Súper', type: 'shopping' });
    const farmacia = await createList(ana, familyId, { name: 'Farmacia', type: 'shopping' });
    const casa = await createList(ana, familyId, { name: 'Casa', type: 'todo' });
    const add = async (listId: string, text: string) => (await ana.agent.post(`/api/lists/${listId}/items`).send({ text }).expect(201)).body.item as { id: string };
    const leche = await add(super_.id, 'Leche');
    const crema = await add(farmacia.id, 'Crema');
    await add(casa.id, 'Barrer');
    await ana.agent.post(`/api/lists/${super_.id}/items/${leche.id}/purchases`).send({ id: randomUUID(), spent: 3 }).expect(200);

    const badges = async () =>
      Object.fromEntries(
        ((await ana.agent.get(`/api/families/${familyId}/lists`)).body.lists as { name: string; paymentPending: boolean }[]).map((c) => [c.name, c.paymentPending]),
      );
    expect(await badges()).toEqual({ Súper: true, Farmacia: false, Casa: false });

    // Comprado sin precio también cuenta
    await ana.agent.post(`/api/lists/${farmacia.id}/items/${crema.id}/purchases`).send({ id: randomUUID(), spent: null }).expect(200);
    expect((await badges()).Farmacia).toBe(true);

    // Registrado (o dado por pagado): desaparece
    await ana.agent.post(`/api/lists/${super_.id}/payments`).send({ accountId: null, items: [{ id: leche.id }] }).expect(201);
    await ana.agent.post(`/api/lists/${farmacia.id}/payments`).send({ accountId: null, items: [{ id: crema.id }] }).expect(201);
    expect(await badges()).toEqual({ Súper: false, Farmacia: false, Casa: false });

    // Una lista archivada no se puede registrar: sin aviso
    const pan = await add(super_.id, 'Pan');
    await ana.agent.post(`/api/lists/${super_.id}/items/${pan.id}/purchases`).send({ id: randomUUID(), spent: 2 }).expect(200);
    await ana.agent.post(`/api/lists/${super_.id}/archive`).expect(200);
    const archived = (await ana.agent.get(`/api/families/${familyId}/lists?archived=true`)).body.lists as { name: string; paymentPending: boolean }[];
    expect(archived.find((l) => l.name === 'Súper')?.paymentPending).toBe(false);
  });
});
