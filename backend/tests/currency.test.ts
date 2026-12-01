import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/config/database.js';
import { ratesService } from '../src/services/rates.service.js';
import { randomUUID } from 'node:crypto';
import { createList, resetDb, setupFamily, type User } from './helpers.js';

/** Primer día de dentro de dos meses: un programado que aún no se ejecuta, sea cual sea la fecha de hoy */
function futureMonthStart(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1)).toISOString().slice(0, 10);
}

/**
 * Moneda por cuenta: el servicio de tasas se simula. 1 USD = 4000 COP el 2026-11-05 y 4200 COP hoy ("latest");
 * 1 EUR = 4500 COP. Con `down` el servicio no responde.
 */
let down = false;
const realFetch = globalThis.fetch;
function fakeRates() {
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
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
  }));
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

  it('cambiar la moneda con movimientos pide el modo; la vista previa trae la tasa y el saldo convertido', async () => {
    const { ana, cop, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${cop.id}/movements`)
      .send({ kind: 'out', amount: 42000, date: '2026-11-05', description: 'Mercado', categoryId: cat })
      .expect(201);
    const preview = (await ana.agent.get(`/api/accounts/${cop.id}/currency-change?to=USD`).expect(200)).body;
    expect(preview).toMatchObject({ from: 'COP', to: 'USD', hasMovements: true, balance: 958000, convertedBalance: 228.1, movements: 2 });
    expect(preview.rate).toBeCloseTo(1 / 4200, 8);
    await ana.agent.get(`/api/accounts/${cop.id}/currency-change?to=usd`).expect(400);

    const body = { name: 'Banco', prefix: 'B', kind: 'bank', currency: 'USD' };
    const res = await ana.agent.put(`/api/accounts/${cop.id}`).send(body);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('ACCOUNT_CURRENCY_MODE_REQUIRED');
  });

  it('convertir: montos, ahorro, programados y aviso con la tasa de hoy; el equivalente de cada movimiento se conserva', async () => {
    const { familyId, ana, cop, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${cop.id}/movements`)
      .send({ kind: 'out', amount: 42000, date: '2026-11-05', description: 'Mercado', categoryId: cat })
      .expect(201);
    const project = (await ana.agent.post(`/api/families/${familyId}/savings`).send({ name: 'Viaje', icon: '✈️' }).expect(201)).body.id;
    await ana.agent.post(`/api/savings/${project}/move`).send({ accountId: cop.id, action: 'set_aside', amount: 84000 }).expect(200);
    await ana.agent
      .post(`/api/families/${familyId}/scheduled`)
      .send({ accountId: cop.id, kind: 'out', amount: 21000, description: 'Netflix', categoryId: cat, rule: { freq: 'monthly', interval: 1, start: futureMonthStart() } })
      .expect(201);
    const before = (await ana.agent.get(`/api/families/${familyId}/summary?from=2026-11-01&to=2026-11-30&freq=month&accounts=${cop.id}`)).body;

    await ana.agent
      .put(`/api/accounts/${cop.id}`)
      .send({ name: 'Banco', prefix: 'B', kind: 'bank', currency: 'USD', currencyMode: 'convert', lowBalanceThreshold: 42000, opening: { amount: 1_000_000, date: '2026-01-01' } })
      .expect(200);
    const acc = await account(ana, cop.id);
    expect(acc).toMatchObject({ currency: 'USD', ownCurrency: 'USD', balance: 228.1, lowBalanceThreshold: 10 });
    const ms = await movements(ana, cop.id);
    expect(ms.find((m) => m.kind === 'out')).toMatchObject({ signedAmount: -10, rate: 4200, groupAmount: -42000 });
    expect(ms.find((m) => m.kind === 'opening')).toMatchObject({ signedAmount: 238.1, groupAmount: 1_000_000 });
    expect(acc.savings.total).toBe(20);
    const sched = (await ana.agent.get(`/api/families/${familyId}/scheduled`)).body.items as { amount: number }[];
    expect(sched[0]!.amount).toBe(5);

    // El Resumen de ese mes no cambia (equivalentes guardados)
    const after = (await ana.agent.get(`/api/families/${familyId}/summary?from=2026-11-01&to=2026-11-30&freq=month&accounts=${cop.id}`)).body;
    expect(after.combined.expense).toBe(before.combined.expense);
    // El proyecto suma lo apartado en dólares con la tasa de hoy
    const savings = (await ana.agent.get(`/api/families/${familyId}/savings`)).body;
    expect(savings.projects[0].saved).toBe(84000);
    expect(savings.accounts.find((a: { id: string }) => a.id === cop.id)).toMatchObject({ currency: 'USD', saved: 20 });
  });

  it('convertir a la moneda del grupo: los movimientos dejan de llevar tasa', async () => {
    const { ana, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'out', amount: 10, date: '2026-11-05', description: 'Libro', categoryId: cat })
      .expect(201);
    await ana.agent.put(`/api/accounts/${usd.id}`).send({ name: 'Dólares', prefix: 'D', kind: 'bank', currency: 'COP', currencyMode: 'convert' }).expect(200);
    const [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ signedAmount: -42000, rate: null, rateStatus: null, groupAmount: -42000 });
    expect((await account(ana, usd.id)).ownCurrency).toBeNull();
  });

  it('solo cambiar la moneda: los montos quedan iguales y cada uno toma la tasa de su día', async () => {
    const { ana, cop, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${cop.id}/movements`)
      .send({ kind: 'out', amount: 10, date: '2026-11-05', description: 'Libro', categoryId: cat })
      .expect(201);
    await ana.agent.put(`/api/accounts/${cop.id}`).send({ name: 'Banco', prefix: 'B', kind: 'bank', currency: 'USD', currencyMode: 'relabel' }).expect(200);
    const out = (await movements(ana, cop.id)).find((m) => m.kind === 'out');
    expect(out).toMatchObject({ signedAmount: -10, rate: 4000, rateStatus: 'auto', groupAmount: -40000 });
  });

  it('el repaso de tasas consulta una vez por día y para si el servicio no responde', async () => {
    const { ana, usd, cat } = await setup();
    down = true;
    for (const day of ['2026-11-05', '2026-11-05', '2026-11-06', '2026-11-07'])
      await ana.agent.post(`/api/accounts/${usd.id}/movements`).send({ kind: 'out', amount: 1, date: day, description: 'X', categoryId: cat }).expect(201);
    const calls = vi.mocked(globalThis.fetch).mock.calls.length;
    expect(await ratesService.ensure()).toBe(4);
    // Servicio caído: un solo día intentado (ese día y "latest", en las dos direcciones), no uno por movimiento
    expect(vi.mocked(globalThis.fetch).mock.calls.length - calls).toBe(4);
    down = false;
    expect(await ratesService.ensure({}, 1)).toBe(3); // un día por llamada (el más reciente): quedan los otros dos días
    expect(await ratesService.ensure()).toBe(0);
  });

  it('ahorro en una cuenta en otra moneda: en su moneda, y el proyecto lo suma con la tasa de hoy', async () => {
    const { familyId, ana, usd, cat } = await setup();
    await ana.agent
      .post(`/api/accounts/${usd.id}/movements`)
      .send({ kind: 'in', amount: 100, date: '2026-11-05', description: 'Pago', categoryId: cat })
      .expect(201);
    const project = (await ana.agent.post(`/api/families/${familyId}/savings`).send({ name: 'Viaje', icon: '✈️', goal: 100000 }).expect(201)).body.id;
    await ana.agent.post(`/api/savings/${project}/move`).send({ accountId: usd.id, action: 'set_aside', amount: 10 }).expect(200);
    const res = await ana.agent.post(`/api/savings/${project}/move`).send({ accountId: usd.id, action: 'set_aside', amount: 95 });
    expect(res.body.error).toBe('SAVINGS_NOT_ENOUGH');
    const list = (await ana.agent.get(`/api/families/${familyId}/savings`)).body;
    expect(list.projects[0]).toMatchObject({ saved: 42000 });
    expect(list.projects[0].accounts[0]).toMatchObject({ amount: 10, currency: 'USD', groupAmount: 42000 });
    expect(list.accounts.find((a: { id: string }) => a.id === usd.id)).toMatchObject({ currency: 'USD', saved: 10, available: 90 });
  });

  it('abono de una deuda desde una cuenta en otra moneda: la deuda recibe el monto y la cuenta su equivalente', async () => {
    const { familyId, ana, usd, cat } = await setup();
    const debt = (await ana.agent.post(`/api/families/${familyId}/debts`).send({ direction: 'owe', title: 'Préstamo', counterparty: 'Banco', amount: 100000 }).expect(201)).body.id;
    await ana.agent
      .post(`/api/debts/${debt}/entries`)
      .send({ kind: 'payment', amount: 42000, date: '2026-11-05', accountId: usd.id, categoryId: cat, accountAmount: 10 })
      .expect(201);
    await ana.agent
      .post(`/api/debts/${debt}/entries`)
      .send({ kind: 'payment', amount: 20000, date: '2026-11-05', accountId: usd.id, categoryId: cat })
      .expect(201);
    const ms = await movements(ana, usd.id);
    expect(ms.map((m) => [m.signedAmount, m.rate, m.rateStatus, m.groupAmount])).toEqual([
      [-10, 4200, 'manual', -42000],
      [-5, 4000, 'manual', -20000],
    ]);
    const d = (await ana.agent.get(`/api/families/${familyId}/debts`)).body.debts[0];
    expect(d.balance).toBe(38000);
  });

  it('registrar el pago de una lista desde una cuenta en otra moneda; desmarcar descuenta en su moneda', async () => {
    const { familyId, ana, usd, cat } = await setup();
    const list = await createList(ana, familyId, { name: 'Súper', type: 'shopping' });
    const add = async (text: string) => (await ana.agent.post(`/api/lists/${list.id}/items`).send({ text }).expect(201)).body.item as { id: string };
    const leche = await add('Leche');
    const pan = await add('Pan');
    await ana.agent.post(`/api/lists/${list.id}/items/${leche.id}/purchases`).send({ id: randomUUID(), spent: 21000 }).expect(200);
    await ana.agent.post(`/api/lists/${list.id}/items/${pan.id}/purchases`).send({ id: randomUUID(), spent: 21000 }).expect(200);
    const pending = (await ana.agent.get(`/api/lists/${list.id}/payments`).expect(200)).body;
    expect(pending.accounts.find((a: { id: string }) => a.id === usd.id)).toMatchObject({ currency: 'USD', groupCurrency: 'COP' });
    await ana.agent
      .post(`/api/lists/${list.id}/payments`)
      .send({ accountId: usd.id, categoryId: cat, items: [{ id: leche.id }, { id: pan.id }], accountAmount: 10 })
      .expect(201);
    let [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ signedAmount: -10, rate: 4200, groupAmount: -42000 });
    // Desmarcar el pan: se descuentan 21.000 COP = 5 USD con la tasa del pago
    await ana.agent.put(`/api/lists/${list.id}/items/${pan.id}/completed`).send({ completed: false }).expect(200);
    [m] = await movements(ana, usd.id);
    expect(m).toMatchObject({ signedAmount: -5, groupAmount: -21000 });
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
