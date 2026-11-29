import { db, type Db } from '../config/database.js';
import type { FamilyRole } from './families.repository.js';

export type AccountKind = 'bank' | 'cash' | 'credit' | 'savings';
export type ViewMode = 'family' | 'members' | 'private';
export type EditMode = 'roles' | 'members';

export interface AccountRow {
  id: string;
  family_id: string;
  owner_id: string | null;
  name: string;
  description: string | null;
  kind: AccountKind;
  prefix: string;
  credit_limit: number | null;
  /** Tarjetas: día de pago de cada mes y día de corte (opcional) */
  payment_day: number | null;
  cut_day: number | null;
  /** En las filas de la vista: la moneda de la cuenta (la propia o la del grupo). En accounts: NULL = la del grupo */
  currency: string | null;
  view_mode: ViewMode;
  edit_mode: EditMode;
  edit_roles: FamilyRole[];
  last_number: number;
  low_balance_threshold: number | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** Cuenta con su saldo, el saldo inicial, el dueño y el acceso del usuario que consulta. */
export interface AccountViewRow extends AccountRow {
  owner_nickname: string | null;
  owner_role: FamilyRole | null;
  /** Moneda de la cuenta: la propia o, si no tiene, la del grupo */
  currency: string;
  /** Moneda propia (NULL: usa la del grupo) */
  own_currency: string | null;
  group_currency: string;
  /** Con movimientos (aparte del saldo inicial): la moneda ya no se cambia */
  has_movements: boolean;
  balance: number;
  opening_amount: number | null;
  opening_date: string | null;
  opening_number: number | null;
  my_view: boolean;
  my_edit: boolean;
  viewer_ids: string[];
  editor_ids: string[];
}

export interface AccountFields {
  name: string;
  description: string | null;
  kind: AccountKind;
  prefix: string;
  creditLimit: number | null;
  /** NULL: la moneda del grupo */
  currency: string | null;
  paymentDay: number | null;
  cutDay: number | null;
  viewMode: ViewMode;
  editMode: EditMode;
  editRoles: FamilyRole[];
  /** Aviso cuando el disponible baja de este monto (null: sin aviso) */
  lowBalanceThreshold: number | null;
}

/** $2 = usuario que consulta */
const VIEW_SELECT = `
  SELECT a.*, u.nickname AS owner_nickname, fm.role AS owner_role,
         a.currency AS own_currency, f.currency AS group_currency, COALESCE(a.currency, f.currency) AS currency,
         EXISTS (SELECT 1 FROM account_movements x WHERE x.account_id = a.id AND x.kind <> 'opening') AS has_movements,
         COALESCE((SELECT sum(CASE WHEN m.kind IN ('out', 'transfer_out') THEN -m.amount ELSE m.amount END)
                     FROM account_movements m WHERE m.account_id = a.id AND m.deleted_at IS NULL), 0) AS balance,
         o.amount AS opening_amount, o.date AS opening_date, o.number AS opening_number,
         COALESCE(me.can_view, false) AS my_view,
         COALESCE(me.can_edit, false) AS my_edit,
         COALESCE((SELECT array_agg(x.user_id ORDER BY x.user_id) FROM account_access x WHERE x.account_id = a.id AND x.can_view), '{}') AS viewer_ids,
         COALESCE((SELECT array_agg(x.user_id ORDER BY x.user_id) FROM account_access x WHERE x.account_id = a.id AND x.can_edit), '{}') AS editor_ids
    FROM accounts a
    JOIN families f ON f.id = a.family_id
    LEFT JOIN users u ON u.id = a.owner_id
    LEFT JOIN family_members fm ON fm.family_id = a.family_id AND fm.user_id = a.owner_id
    LEFT JOIN account_access me ON me.account_id = a.id AND me.user_id = $2
    LEFT JOIN account_movements o ON o.account_id = a.id AND o.kind = 'opening'`;

export const accountsRepository = {
  /** Todas las cuentas del grupo (activas o archivadas); quién ve cada una lo decide el servicio. */
  async listForFamily(familyId: string, userId: string, archived: boolean, conn: Db = db()): Promise<AccountViewRow[]> {
    const { rows } = await conn.query<AccountViewRow>(
      `${VIEW_SELECT} WHERE a.family_id = $1 AND (a.archived_at IS NOT NULL) = $3 ORDER BY a.created_at`,
      [familyId, userId, archived],
    );
    return rows;
  },

  async find(id: string, userId: string, conn: Db = db()): Promise<AccountViewRow | null> {
    const { rows } = await conn.query<AccountViewRow>(`${VIEW_SELECT} WHERE a.id = $1`, [id, userId]);
    return rows[0] ?? null;
  },

  async prefixTaken(familyId: string, prefix: string, exceptId: string | null, conn: Db = db()): Promise<boolean> {
    const { rowCount } = await conn.query(
      'SELECT 1 FROM accounts WHERE family_id = $1 AND prefix = $2 AND id IS DISTINCT FROM $3',
      [familyId, prefix, exceptId],
    );
    return !!rowCount;
  },

  /** Crea la cuenta; si el id ya existe (reenvío) no hace nada y devuelve false. */
  async create(id: string, familyId: string, ownerId: string, f: AccountFields, conn: Db): Promise<boolean> {
    const { rowCount } = await conn.query(
      `INSERT INTO accounts (id, family_id, owner_id, name, description, kind, prefix, credit_limit, view_mode, edit_mode, edit_roles, low_balance_threshold,
                             payment_day, cut_day, currency)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (id) DO NOTHING`,
      [id, familyId, ownerId, f.name, f.description, f.kind, f.prefix, f.creditLimit, f.viewMode, f.editMode, f.editRoles, f.lowBalanceThreshold, f.paymentDay, f.cutDay, f.currency],
    );
    return !!rowCount;
  },

  async update(id: string, f: AccountFields, conn: Db): Promise<void> {
    await conn.query(
      `UPDATE accounts SET name = $2, description = $3, kind = $4, prefix = $5, credit_limit = $6,
              view_mode = $7, edit_mode = $8, edit_roles = $9,
              -- Cambiar el umbral vuelve a permitir el aviso
              low_balance_notified_at = CASE WHEN low_balance_threshold IS DISTINCT FROM $10 THEN NULL ELSE low_balance_notified_at END,
              low_balance_threshold = $10, payment_day = $11, cut_day = $12, currency = $13, updated_at = now()
        WHERE id = $1`,
      [id, f.name, f.description, f.kind, f.prefix, f.creditLimit, f.viewMode, f.editMode, f.editRoles, f.lowBalanceThreshold, f.paymentDay, f.cutDay, f.currency],
    );
  },

  /** Reemplaza las personas elegidas. */
  async setAccess(accountId: string, entries: { userId: string; canView: boolean; canEdit: boolean }[], conn: Db): Promise<void> {
    await conn.query('DELETE FROM account_access WHERE account_id = $1', [accountId]);
    if (!entries.length) return;
    await conn.query(
      `INSERT INTO account_access (account_id, user_id, can_view, can_edit)
       SELECT $1, * FROM unnest($2::uuid[], $3::boolean[], $4::boolean[])`,
      [accountId, entries.map((e) => e.userId), entries.map((e) => e.canView), entries.map((e) => e.canEdit)],
    );
  },

  /** Siguiente número de movimiento de la cuenta (nunca se reutiliza). */
  async nextNumber(accountId: string, conn: Db): Promise<number> {
    const { rows } = await conn.query<{ last_number: number }>(
      'UPDATE accounts SET last_number = last_number + 1 WHERE id = $1 RETURNING last_number',
      [accountId],
    );
    return rows[0]!.last_number;
  },

  /** Crea o cambia el saldo inicial. */
  async setOpening(accountId: string, amount: number, date: string, userId: string, conn: Db): Promise<void> {
    const { rowCount } = await conn.query(
      `UPDATE account_movements SET amount = $2, date = $3, updated_at = now(),
              -- La tasa automática se vuelve a buscar para la fecha nueva; la escrita a mano se queda
              rate = CASE WHEN rate_status = 'manual' THEN rate END, rate_status = CASE WHEN rate_status = 'manual' THEN 'manual' END
        WHERE account_id = $1 AND kind = 'opening'`,
      [accountId, amount, date],
    );
    if (rowCount) return;
    const number = await accountsRepository.nextNumber(accountId, conn);
    await conn.query(
      `INSERT INTO account_movements (account_id, number, kind, amount, date, description, created_by)
       VALUES ($1, $2, 'opening', $3, $4, 'Saldo inicial', $5)`,
      [accountId, number, amount, date, userId],
    );
  },

  /** ¿Tiene movimientos además del saldo inicial (también borrados)? Entonces cambiar su moneda pide convertir o no */
  async hasMovements(accountId: string, conn: Db = db()): Promise<boolean> {
    const { rowCount } = await conn.query("SELECT 1 FROM account_movements WHERE account_id = $1 AND kind <> 'opening' LIMIT 1", [accountId]);
    return !!rowCount;
  },

  /** Lo que cambia al pasar la cuenta a otra moneda: movimientos, programados y ahorro apartado */
  async currencyCounts(accountId: string, conn: Db = db()) {
    const { rows } = await conn.query<{ movements: number; scheduled: number; savings: number }>(
      `SELECT (SELECT count(*)::int FROM account_movements WHERE account_id = $1 AND deleted_at IS NULL) AS movements,
              (SELECT count(*)::int FROM scheduled_movements WHERE account_id = $1 AND ended_at IS NULL) AS scheduled,
              (SELECT count(*)::int FROM savings_entries WHERE account_id = $1) AS savings`,
      [accountId],
    );
    return rows[0]!;
  },

  /**
   * Cambiar la moneda convirtiendo los montos con un factor (tasa de hoy de la moneda vieja a la nueva):
   * movimientos (también borrados, por si se restauran), ahorro apartado, programados de la cuenta, cupo y aviso
   * de disponible bajo. Un monto que se haría 0 queda en 0,01. Cada movimiento conserva su equivalente en la
   * moneda del grupo (su tasa nueva es equivalente / monto nuevo); sin equivalente queda pendiente. Si la moneda
   * nueva es la del grupo, ya no llevan tasa.
   * @param oldIsGroup la moneda vieja era la del grupo (el equivalente es el monto)
   */
  async convertCurrency(accountId: string, factor: number, oldIsGroup: boolean, newIsGroup: boolean, conn: Db): Promise<void> {
    const converted = (col: string) => `CASE WHEN round(${col} * $2, 2) = 0 THEN sign(${col}) * 0.01 ELSE round(${col} * $2, 2) END`;
    await conn.query(
      `WITH x AS (
         SELECT id, rate_status, CASE WHEN $3 THEN amount ELSE group_amount END AS g, ${converted('amount')} AS na
           FROM account_movements WHERE account_id = $1)
       UPDATE account_movements m
          SET amount = x.na,
              rate = CASE WHEN $4 OR x.g IS NULL OR x.g = 0 THEN NULL ELSE round(x.g / x.na, 10) END,
              rate_status = CASE WHEN $4 THEN NULL WHEN x.g IS NULL OR x.g = 0 THEN 'pending'
                                 WHEN x.rate_status = 'manual' THEN 'manual' ELSE 'auto' END,
              rate_at = CASE WHEN $4 THEN NULL ELSE m.rate_at END
         FROM x WHERE m.id = x.id`,
      [accountId, factor, oldIsGroup, newIsGroup],
    );
    await conn.query(`UPDATE savings_entries SET amount = ${converted('amount')} WHERE account_id = $1`, [accountId, factor]);
    await conn.query(`UPDATE scheduled_movements SET amount = ${converted('amount')}, updated_at = now() WHERE account_id = $1`, [accountId, factor]);
    await conn.query(
      `UPDATE accounts SET credit_limit = round(credit_limit * $2, 2), low_balance_threshold = round(low_balance_threshold * $2, 2),
              updated_at = now() WHERE id = $1`,
      [accountId, factor],
    );
  },

  /**
   * Cambiar la moneda sin convertir (los montos ya estaban en la moneda nueva): solo cambian las tasas.
   * En la moneda del grupo no llevan; en otra, quedan con la tasa de hoy pendientes de la de su día
   * (la trae el envío de cada hora; mientras tanto el equivalente es aproximado).
   */
  relabelCurrency: (accountId: string, newIsGroup: boolean, todayRate: number | null, conn: Db) =>
    conn.query(
      `UPDATE account_movements
          SET rate = CASE WHEN $2 THEN NULL ELSE $3::numeric END,
              rate_status = CASE WHEN $2 THEN NULL ELSE 'pending' END,
              rate_at = CASE WHEN $2 THEN NULL ELSE now() END
        WHERE account_id = $1`,
      [accountId, newIsGroup, todayRate],
    ),

  removeOpening: (accountId: string, conn: Db) =>
    conn.query("DELETE FROM account_movements WHERE account_id = $1 AND kind = 'opening'", [accountId]),

  setArchived: (id: string, archived: boolean) =>
    db().query('UPDATE accounts SET archived_at = CASE WHEN $2 THEN now() END, updated_at = now() WHERE id = $1', [id, archived]),

  delete: (id: string) => db().query('DELETE FROM accounts WHERE id = $1', [id]),

  /**
   * Alguien sale del grupo: sus cuentas privadas se borran (nadie más las podría ver),
   * las demás pasan a los líderes y deja de estar entre las personas elegidas.
   */
  async onMemberLeft(familyId: string, userId: string, conn: Db): Promise<void> {
    await conn.query("DELETE FROM accounts WHERE family_id = $1 AND owner_id = $2 AND view_mode = 'private'", [familyId, userId]);
    await conn.query('UPDATE accounts SET owner_id = NULL, updated_at = now() WHERE family_id = $1 AND owner_id = $2', [familyId, userId]);
    await conn.query(
      'DELETE FROM account_access x USING accounts a WHERE a.id = x.account_id AND a.family_id = $1 AND x.user_id = $2',
      [familyId, userId],
    );
  },
};
