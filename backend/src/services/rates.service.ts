import { db } from '../config/database.js';
import { env } from '../config/env.js';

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
   * Pone la tasa del día de cada movimiento de cuentas en otra moneda que no la tenga o que quedó
   * pendiente (hecho sin conexión). Las escritas a mano no se tocan. Devuelve cuántos quedaron sin tasa.
   */
  async ensure(filter: { accountIds?: string[]; movementIds?: string[] } = {}): Promise<number> {
    const { rows } = await db().query<{ id: string; date: string; currency: string; group_currency: string }>(
      `SELECT m.id, to_char(m.date, 'YYYY-MM-DD') AS date, a.currency, f.currency AS group_currency
         FROM account_movements m
         JOIN accounts a ON a.id = m.account_id
         JOIN families f ON f.id = a.family_id
        WHERE a.currency IS NOT NULL AND a.currency <> f.currency AND m.deleted_at IS NULL
          AND (m.rate IS NULL OR m.rate_status = 'pending')
          AND ($1::uuid[] IS NULL OR m.account_id = ANY($1::uuid[]))
          AND ($2::uuid[] IS NULL OR m.id = ANY($2::uuid[]))`,
      [filter.accountIds ?? null, filter.movementIds ?? null],
    );
    let missing = 0;
    for (const m of rows) {
      const rate = await this.rate(m.currency, m.group_currency, m.date, true);
      if (rate === null) {
        // Queda pendiente (sin equivalente hasta tenerla); se reintenta en el envío de cada hora
        await db().query("UPDATE account_movements SET rate_status = 'pending' WHERE id = $1 AND rate IS NULL", [m.id]);
        missing++;
        continue;
      }
      await db().query("UPDATE account_movements SET rate = $2, rate_status = 'auto' WHERE id = $1", [m.id, rate]);
    }
    return missing;
  },
};
