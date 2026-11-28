import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/config/database.js';
import { ratesService } from '../src/services/rates.service.js';
import { resetDb, setupFamily, type User } from './helpers.js';

/**
 * Moneda por cuenta: el servicio de tasas se simula. 1 USD = 4000 COP el 2026-11-05 y 4200 COP hoy ("latest");
 * 1 EUR = 4500 COP. Con `down` el servicio no responde.
 */
let down = false;
const realFetch = globalThis.fetch;
function fakeRates() {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes('currency-api')) return realFetch(input, init);
    if (down) throw new Error('offline');
    const day = /@([\d-]+|latest)/.exec(url)?.[1] ?? /\/\/([\d-]+|latest)\./.exec(url)?.[1] ?? 'latest';
    const base = /currencies\/(\w+)\.json/.exec(url)![1]!;
    const table: Record<string, Record<string, number>> = {
      usd: { cop: day === '2026-11-05' ? 4000 : 4200, eur: 0.9 },
      eur: { cop: 4500, usd: 1.1 },
      cop: { usd: 1 / 4200, eur: 1 / 4500 },
    };
    return new Response(JSON.stringify({ date: day === 'latest' ? '2026-11-27' : day, [base]: table[base] }), { status: 200 });
  });
}

type Movement = { id: string; kind: string; signedAmount: number; rate: number | null; rateStatus: string | null; groupAmount: number | null };

async function createAccount(user: User, familyId: string, body: Record<string, unknown>) {
  return (await user.agent.post(`/api/families/${familyId}/accounts`).send({ kind: 'bank', ...body }).expect(201)).body.account as {
    id: string;
    currency: string;
    ownCurrency: string | null;
    groupCurrency: string;
    rateToday: number | null;
  };
}
const account = async (user: User, id: string) => (await user.agent.get(`/api/accounts/${id}`).expect(200)).body.account;
const movements = async (user: User, accountId: string) =>
  (await user.agent.get(`/api/accounts/${accountId}/movements`).expect(200)).body.movements as Movement[];
const categoryId = async (user: User, familyId: string) =>
  ((await user.agent.get(`/api/families/${familyId}/categories`)).body.categories as { id: string }[])[0]!.id;

async function setup() {
  const { familyId, users } = await setupFamily(['ana']);
  await users.ana!.agent.patch(`/api/families/${familyId}`).send({ currency: 'COP' }).expect(200);
  const cop = await createAccount(users.ana!, familyId, { name: 'Banco', prefix: 'B', opening: { amount: 1_000_000, date: '2026-01-01' } });
  const usd = await createAccount(users.ana!, familyId, { name: 'Dólares', prefix: 'D', currency: 'USD' });
  return { familyId, ana: users.ana!, cop, usd, cat: await categoryId(users.ana!, familyId) };
}

describe('moneda por cuenta', () => {
  beforeEach(async () => {
    await resetDb();
    await db().query('TRUNCATE exchange_rates');
    down = false;
    fakeRates();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('la cuenta guarda su moneda; la de la moneda del grupo queda sin moneda propia', async () => {
    const { familyId, ana, cop, usd } = await setup();
    expect(cop).toMatchObject({ currency: 'COP', ownCurrency: null, groupCurrency: 'COP', rateToday: 1 });
    expect(usd).toMatchObject({ currency: 'USD', ownCurrency: 'USD', groupCurrency: 'COP', rateToday: 4200 });
    const same = await createAccount(ana, familyId, { name: 'Otra', prefix: 'O', currency: 'COP' });
    expect(same.ownCurrency).toBeNull();
    await ana.agent.post(`/api/families/${familyId}/accounts`).send({ kind: 'bank', name: 'Mal', currency: 'usd' }).expect(400);
  });

  it('cada movimiento guarda la tasa de su día y el equivalente; la escrita a mano no se toca', async () => {
    const { ana, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'out', amount: 10, date: '2026-11-05', description: 'Libro', categoryId: cat })
      .expect(201);
    let [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ rate: 4000, rateStatus: 'auto', groupAmount: -40000 });

    // Cambiar la fecha vuelve a traer la tasa (la del día nuevo)
    await ana.agent.patch(`/api/movements/${m!.id}`).send({ date: '2026-11-20' }).expect(200);
    [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ rate: 4200, rateStatus: 'auto', groupAmount: -42000 });

    // A mano: queda manual y no cambia con la fecha
    await ana.agent.patch(`/api/movements/${m!.id}`).send({ rate: 3900 }).expect(200);
    await ana.agent.patch(`/api/movements/${m!.id}`).send({ date: '2026-11-05' }).expect(200);
    [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ rate: 3900, rateStatus: 'manual', groupAmount: -39000 });

  });

  it('sin el servicio la tasa queda pendiente y se confirma después', async () => {
    const { ana, usd, cat } = await setup();
    down = true;
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'in', amount: 5, date: '2026-11-05', description: 'Venta', categoryId: cat })
      .expect(201);
    expect((await movements(ana, usd.id))[0]).toMatchObject({ rate: null, rateStatus: 'pending', groupAmount: null });

    // Hecho sin conexión en la app: llega con la última tasa guardada, pendiente de confirmar
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'in', amount: 1, date: '2026-11-05', description: 'Otra', categoryId: cat, rate: 4100, rateStatus: 'pending', rateAt: '2026-11-04T10:00:00Z' })
      .expect(201);
    expect((await movements(ana, usd.id)).find((m) => m.signedAmount === 1)).toMatchObject({ rate: 4100, rateStatus: 'pending' });

    down = false;
    expect(await ratesService.ensure()).toBe(0);
    for (const m of await movements(ana, usd.id)) expect(m).toMatchObject({ rate: 4000, rateStatus: 'auto' });
  });

  it('la moneda solo cambia mientras la cuenta no tiene movimientos', async () => {
    const { ana, usd, cat } = await setup();
    const body = { name: 'Dólares', prefix: 'D', kind: 'bank' };
    await ana.agent.put(`/api/accounts/${usd.id}`).send({ ...body, currency: 'EUR' }).expect(200);
    expect((await account(ana, usd.id)).currency).toBe('EUR');
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'out', amount: 1, date: '2026-11-05', description: 'X', categoryId: cat })
      .expect(201);
    const res = await ana.agent.put(`/api/accounts/${usd.id}`).send({ ...body, currency: 'USD' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('ACCOUNT_CURRENCY_LOCKED');
    // Sin moneda en el cuerpo se conserva
    await ana.agent.put(`/api/accounts/${usd.id}`).send({ ...body, name: 'Euros' }).expect(200);
    expect((await account(ana, usd.id)).currency).toBe('EUR');
  });

  it('transferencia entre monedas: lo que sale y lo que llega', async () => {
    const { ana, cop, usd } = await setup();
    await ana.agent
      .post('/api/transfers')
      .send({ fromAccountId: cop.id, toAccountId: usd.id, amount: 410_000, toAmount: 100, date: '2026-11-05', description: 'Compra dólares' })
      .expect(201);
    const [inUsd] = await movements(ana, usd.id);
    expect(inUsd).toMatchObject({ kind: 'transfer_in', signedAmount: 100, rate: 4100, rateStatus: 'manual', groupAmount: 410000 });

    // Sin lo que llega: con la tasa del día
    await ana.agent
      .post('/api/transfers')
      .send({ fromAccountId: usd.id, toAccountId: cop.id, amount: 10, date: '2026-11-05', description: 'Vender' })
      .expect(201);
    const back = (await movements(ana, cop.id)).find((m) => m.kind === 'transfer_in');
    expect(back?.signedAmount).toBe(40000);
  });

  it('resumen en la moneda del grupo: flujos con la tasa de cada movimiento, saldos con la de hoy', async () => {
    const { familyId, ana, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'in', amount: 100, date: '2026-11-05', description: 'Pago', categoryId: cat })
      .expect(201);
    const res = await ana.agent.get(`/api/families/${familyId}/summary?from=2026-11-01&to=2026-11-30&freq=month&accounts=${usd.id}`).expect(200);
    expect(res.body.combined.income).toBe(400000);
    expect(res.body.balances.real).toBe(420000);
  });

  it('ahorros, abonos y pagos de listas solo con cuentas de la moneda del grupo', async () => {
    const { familyId, ana, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'in', amount: 100, date: '2026-11-05', description: 'Pago', categoryId: cat })
      .expect(201);
    const project = (await ana.agent.post(`/api/families/${familyId}/savings`).send({ name: 'Viaje', icon: '✈️' }).expect(201)).body.id;
    const res = await ana.agent.post(`/api/savings/${project}/move`).send({ accountId: usd.id, action: 'set_aside', amount: 10 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ACCOUNT_OTHER_CURRENCY');
    const list = (await ana.agent.get(`/api/families/${familyId}/savings`).expect(200)).body;
    expect(list.accounts.map((a: { id: string }) => a.id)).not.toContain(usd.id);
  });

  it('tarjeta en otra moneda: su deuda en su moneda y el total convertido con la tasa de hoy', async () => {
    const { familyId, ana } = await setup();
    await createAccount(ana, familyId, { name: 'Visa', prefix: 'V', kind: 'credit', creditLimit: 1000, currency: 'USD', opening: { amount: -50, date: '2026-01-01' } });
    const debts = (await ana.agent.get(`/api/families/${familyId}/debts`).expect(200)).body;
    expect(debts.cards[0]).toMatchObject({ currency: 'USD', debt: 50, groupDebt: 210000 });
    expect(debts.totals.cards).toBe(210000);
  });

  it('cambiar la moneda del grupo: la que coincide pasa a ser la del grupo y las demás se recalculan con la tasa de hoy', async () => {
    const { familyId, ana, cop, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'out', amount: 10, date: '2026-11-05', description: 'Libro', categoryId: cat })
      .expect(201);
    await ana.agent.patch(`/api/families/${familyId}`).send({ currency: 'USD' }).expect(200);
    expect(await account(ana, usd.id)).toMatchObject({ currency: 'USD', ownCurrency: null });
    expect((await movements(ana, usd.id))[0]).toMatchObject({ rate: null, groupAmount: -10 });
    // Las cuentas sin moneda propia siguen en la del grupo (ahora USD)
    expect((await account(ana, cop.id)).currency).toBe('USD');

    const eur = await createAccount(ana, familyId, { name: 'Euros', prefix: 'E', currency: 'EUR' });
    await ana.agent
      .post(`/api/accounts/${eur.id}/movements`)
      .send({ kind: 'out', amount: 10, date: '2026-11-05', description: 'Café', categoryId: cat })
      .expect(201);
    await ana.agent.patch(`/api/families/${familyId}`).send({ currency: 'COP' }).expect(200);
    expect((await movements(ana, eur.id))[0]).toMatchObject({ rate: 4500, groupAmount: -45000 });
  });

  it('GET /api/rates: la tasa entre dos monedas en un día', async () => {
    const { ana } = await setup();
    const res = await ana.agent.get('/api/rates?from=USD&to=COP&date=2026-11-05').expect(200);
    expect(res.body).toMatchObject({ from: 'USD', to: 'COP', rate: 4000 });
    expect((await ana.agent.get('/api/rates?from=COP&to=COP').expect(200)).body.rate).toBe(1);
  });
});
