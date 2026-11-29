import { db } from '../config/database.js';
import { env } from '../config/env.js';
import { badRequest } from '../lib/http-error.js';

/**
 * Tasas de cambio para la moneda por cuenta. Se guardan por día y moneda base en exchange_rates:
 * una consulta al servicio por día y moneda. Sin conexión con el servicio, devuelve null y el
 * movimiento queda con la tasa pendiente (se reintenta en el envío de cada hora).
 */

const todayUtc = () => new Date().toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 1e10) / 1e10;

async function fetchRates(base: string, day: string | 'latest'): Promise<{ day: string; rates: Record<string, number> } | null> {
  for (const template of env.ratesUrls) {
    const url = template.replace('{date}', day).replace('{base}', base.toLowerCase());
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const body = (await res.json()) as Record<string, unknown>;
      const rates = body[base.toLowerCase()];
      if (rates && typeof rates === 'object') {
        return { day: typeof body['date'] === 'string' ? body['date'] : day === 'latest' ? todayUtc() : day, rates: rates as Record<string, number> };
      }
    } catch {
      // la siguiente dirección
    }
  }
  return null;
}

/**
 * Tasas de una moneda base en un día (las de hoy si el día es hoy o futuro); null si no se pudieron traer.
 * @param stale sin el servicio, usar la última guardada de esa moneda (para mostrar, no para guardar en un movimiento)
 */
async function ratesOf(base: string, date: string, stale: boolean): Promise<Record<string, number> | null> {
  const today = todayUtc();
  const day = date < today ? date : today;
  const cached = await db().query<{ rates: Record<string, number> }>('SELECT rates FROM exchange_rates WHERE day = $1 AND base = $2', [day, base]);
  if (cached.rows[0]) return cached.rows[0].rates;
  // Un día sin tasas publicadas (muy viejo, por ejemplo): se usa la más reciente
  const fetched = (day < today ? await fetchRates(base, day) : null) ?? (await fetchRates(base, 'latest'));
  if (!fetched) {
    if (!stale) return null;
    // Sin el servicio: la última que se guardó de esa moneda (mejor que nada; no se guarda para ese día)
    const last = await db().query<{ rates: Record<string, number> }>('SELECT rates FROM exchange_rates WHERE base = $1 ORDER BY day DESC LIMIT 1', [base]);
    return last.rows[0]?.rates ?? null;
  }
  await db().query(
    `INSERT INTO exchange_rates (day, base, rates) VALUES ($1, $2, $3)
     ON CONFLICT (day, base) DO UPDATE SET rates = EXCLUDED.rates, fetched_at = now()`,
    [day, base, JSON.stringify(fetched.rates)],
  );
  return fetched.rates;
}

export const ratesService = {
  /**
   * Unidades de `to` por 1 unidad de `from` en la fecha (o hoy); 1 si son la misma moneda.
   * @param exact solo la del servicio para ese día (sin caer en la última guardada): la que se guarda en un movimiento
   */
  async rate(from: string, to: string, date: string = todayUtc(), exact = false): Promise<number | null> {
    if (from === to) return 1;
    const rates = await ratesOf(from, date, !exact).catch(() => null);
    const value = rates?.[to.toLowerCase()];
    return typeof value === 'number' && value > 0 ? round(value) : null;
  },

  /**
   * Tasas de hoy a la moneda del grupo, para pasar montos de cuentas en otra moneda (saldos, ahorro apartado).
   * Devuelve una función: 1 en la misma moneda; sin servicio ni tasa guardada, 1 (como el Resumen).
   */
  async todayConverter(rows: { currency: string; group_currency: string }[]): Promise<(row: { currency: string; group_currency: string }) => number> {
    const rates = new Map<string, number>();
    for (const r of rows) {
      const key = `${r.currency}>${r.group_currency}`;
      if (!rates.has(key)) rates.set(key, r.currency === r.group_currency ? 1 : ((await this.rate(r.currency, r.group_currency)) ?? 1));
    }
    return (row) => rates.get(`${row.currency}>${row.group_currency}`) ?? 1;
  },

  /**
   * Un monto en la moneda del grupo (lo que recibe una deuda o una lista) pagado desde una cuenta en otra moneda:
   * lo que sale de la cuenta (el escrito o, si falta, con la tasa del día) y la tasa que deja el equivalente exacto.
   * En la misma moneda devuelve el mismo monto y sin tasa.
   */
  async inAccountCurrency(
    account: { currency: string; group_currency: string },
    groupAmount: number,
    date: string,
    given?: number | null,
  ): Promise<{ amount: number; rate: number | null }> {
    if (account.currency === account.group_currency) return { amount: groupAmount, rate: null };
    let amount = given ?? null;
    if (!amount) {
      const rate = await this.rate(account.currency, account.group_currency, date);
      if (!rate) throw badRequest('RATE_UNAVAILABLE');
      amount = Math.max(0.01, Math.round((groupAmount / rate) * 100) / 100);
    }
    return { amount, rate: round(groupAmount / amount) };
  },

  /**
   * Pone la tasa del día de cada movimiento de cuentas en otra moneda que no la tenga o que quedó
   * pendiente (hecho sin conexión, o tras cambiar la moneda de la cuenta). Las escritas a mano no se tocan.
   * Consulta una vez por moneda y día, hasta `maxDays` días distintos por llamada (el resto queda para la
   * siguiente), y para en cuanto el servicio no responde. Devuelve cuántos quedaron sin tasa.
   */
  async ensure(filter: { accountIds?: string[]; movementIds?: string[] } = {}, maxDays = 20): Promise<number> {
    const { rows } = await db().query<{ id: string; date: string; currency: string; group_currency: string }>(
      `SELECT m.id, to_char(m.date, 'YYYY-MM-DD') AS date, a.currency, f.currency AS group_currency
         FROM account_movements m
         JOIN accounts a ON a.id = m.account_id
         JOIN families f ON f.id = a.family_id
        WHERE a.currency IS NOT NULL AND a.currency <> f.currency AND m.deleted_at IS NULL
          AND (m.rate IS NULL OR m.rate_status = 'pending')
          AND ($1::uuid[] IS NULL OR m.account_id = ANY($1::uuid[]))
          AND ($2::uuid[] IS NULL OR m.id = ANY($2::uuid[]))
        ORDER BY m.date DESC`,
      [filter.accountIds ?? null, filter.movementIds ?? null],
    );
    const groups = new Map<string, { from: string; to: string; date: string; ids: string[] }>();
    for (const m of rows) {
      const key = `${m.currency}>${m.group_currency}@${m.date}`;
      const g = groups.get(key) ?? { from: m.currency, to: m.group_currency, date: m.date, ids: [] };
      g.ids.push(m.id);
      groups.set(key, g);
    }
    let missing = 0;
    let days = 0;
    let down = false;
    for (const g of groups.values()) {
      let rate: number | null = null;
      if (!down && days < maxDays) {
        days++;
        rate = await this.rate(g.from, g.to, g.date, true);
        down = rate === null;
      }
      if (rate === null) {
        // Queda pendiente (sin equivalente si no tenía tasa); se reintenta en el envío de cada hora
        await db().query("UPDATE account_movements SET rate_status = 'pending' WHERE id = ANY($1::uuid[])", [g.ids]);
        missing += g.ids.length;
        continue;
      }
      await db().query("UPDATE account_movements SET rate = $2, rate_status = 'auto' WHERE id = ANY($1::uuid[])", [g.ids, rate]);
    }
    return missing;
  },
};
