import { randomUUID } from 'node:crypto';
import { withTransaction, type Db } from '../config/database.js';
import { badRequest, forbidden } from '../lib/http-error.js';
import { todayIn } from '../lib/recurrence.js';
import { accountsRepository } from '../repositories/accounts.repository.js';
import { categoriesRepository } from '../repositories/categories.repository.js';
import { listPaymentsRepository, type PaymentExtra, type PaymentItemRow } from '../repositories/list-payments.repository.js';
import { listsRepository } from '../repositories/lists.repository.js';
import { movementsRepository } from '../repositories/movements.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { computeAccess, getAccountAccess } from './accounts.service.js';
import { ratesService } from './rates.service.js';
import { seedIfNeeded } from './categories.service.js';
import { financeAlerts } from './finance-alerts.service.js';
import { itemsService } from './items.service.js';
import { getAccess, type ListAccess } from './lists.service.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const code = (prefix: string | null, n: number | null) => (prefix && n ? `${prefix}${String(n).padStart(4, '0')}` : null);

/** "Súper + Farmacia · 6 artículos + Impuestos, Bolsas" en el idioma de quien registra */
function description(lists: string[], count: number, extras: PaymentExtra[], locale: string): string {
  const what = locale === 'en' ? (count === 1 ? 'item' : 'items') : count === 1 ? 'artículo' : 'artículos';
  const labels = extras.map((e) => e.label ?? (locale === 'en' ? 'other' : 'otros'));
  const plus = labels.length ? ` + ${[...new Set(labels)].join(', ')}` : '';
  return `${lists.join(' + ')} · ${count} ${what}${plus}`.slice(0, 200);
}

async function shoppingAccess(listId: string, userId: string) {
  const access = await getAccess(listId, userId);
  if (!access.list.features.includes('purchases')) throw badRequest('PURCHASES_DISABLED');
  return access;
}

export interface RegisterInput {
  id?: string;
  /** null: "No registrar" (se da por pagado sin crear movimiento) */
  accountId: string | null;
  categoryId?: string | null;
  date?: string;
  /**
   * Artículos elegidos (de esta lista o de otras listas de compras del grupo). price: lo pagado por un artículo
   * sin precio o por comprar. Sin la lista (versión anterior de la app): todo lo pendiente de esta lista.
   */
  items?: { id: string; price?: number | null }[];
  /** Adicionales del pago (impuestos, bolsas, propina…) */
  extras?: { label: string; amount: number }[];
  /** Total real del recibo; la diferencia con lo sumado queda como adicional */
  total?: number | null;
  /** Cuenta en otra moneda: lo que salió de la cuenta en su moneda (si falta, el total con la tasa del día) */
  accountAmount?: number | null;
}

/**
 * Registrar pago (listas de compras): junta en un solo movimiento lo pagado en los artículos desde el último pago.
 * La lista recuerda la categoría y la última cuenta. Desmarcar un artículo pagado lo descuenta del movimiento
 * (si el pago queda en cero, el movimiento se borra); reiniciar la lista borra los movimientos de sus pagos.
 */
export const listPaymentsService = {
  /** Lo pendiente de registrar, las cuentas donde la persona puede registrarlo y los últimos pagos */
  async pending(listId: string, userId: string) {
    const access = await shoppingAccess(listId, userId);
    const familyId = access.list.family_id;
    await seedIfNeeded(familyId, userId);
    const [items, settings, recent, accounts, categories] = await Promise.all([
      listPaymentsRepository.pendingItems(listId),
      listPaymentsRepository.settings(listId),
      listPaymentsRepository.recent(listId),
      accountsRepository.listForFamily(familyId, userId, false),
      categoriesRepository.listForFamily(familyId),
    ]);
    const editable = accounts.filter((a) => computeAccess(a, access.role, userId).canEdit);
    const visible = new Set(accounts.filter((a) => computeAccess(a, access.role, userId).canView).map((a) => a.id));
    const [links, unpriced, toBuy, otherLists] = await Promise.all([
      listPaymentsRepository.links(listId, null),
      listPaymentsRepository.unpricedItems(listId),
      listPaymentsRepository.toBuyItems(listId),
      payableLists(familyId, userId),
    ]);
    return {
      listId,
      listName: access.list.name,
      currency: access.list.currency,
      canRegister: access.canCheck,
      total: r2(items.reduce((s, i) => s + i.amount, 0)),
      items: items.map((i) => ({ id: i.id, text: i.text, amount: r2(i.amount) })),
      /** Comprados sin precio: se pueden incluir y poner su precio o solo el total */
      unpriced: unpriced.map((i) => ({ id: i.id, text: i.text })),
      /** Por comprar: si se incluyen quedan comprados */
      toBuy: toBuy.map((i) => ({ id: i.id, text: i.text, amount: i.amount, unit: i.unit, purchased: i.purchased })),
      /** Otras listas de compras del grupo de las que se pueden agregar artículos */
      otherLists: otherLists.filter((l) => l.id !== listId),
      accountId: editable.some((a) => a.id === settings.payment_account_id) ? settings.payment_account_id : null,
      categoryId: settings.payment_category_id,
      // Moneda por cuenta: los precios están en la moneda del grupo; en una cuenta en otra moneda se paga su equivalente
      accounts: editable.map((a) => ({ id: a.id, name: a.name, kind: a.kind, currency: a.currency, groupCurrency: a.group_currency })),
      categories: categories.filter((c) => !c.disabled_at).map((c) => ({ id: c.id, name: c.name, icon: c.icon })),
      /** Artículos que están en un pago con movimiento (desmarcarlos lo descuenta) */
      paidItems: [...new Set(links.filter((l) => l.movement_id && !l.movement_deleted && l.amount > 0).map((l) => l.item_id))],
      recent: recent.map((p) => ({
        id: p.id,
        amount: r2(p.amount),
        items: p.items_count,
        registered: p.registered,
        account: p.account_id && visible.has(p.account_id) ? { id: p.account_id, name: p.account_name } : null,
        movementCode: p.account_id && visible.has(p.account_id) && !p.movement_deleted ? code(p.account_prefix, p.movement_number) : null,
        movementDeleted: !!p.movement_deleted || (p.registered && !p.movement_id),
        by: p.created_by ? { id: p.created_by, nickname: p.created_by_nickname } : null,
        at: p.created_at,
      })),
    };
  },

  async register(listId: string, userId: string, input: RegisterInput) {
    const access = await shoppingAccess(listId, userId);
    if (!access.canCheck) throw forbidden(access.list.archived_at ? 'LIST_ARCHIVED' : 'LIST_READ_ONLY');
    const paymentId = input.id ?? randomUUID();
    if (await listPaymentsRepository.find(paymentId)) return { id: paymentId }; // reenvío

    let account: Awaited<ReturnType<typeof getAccountAccess>> | null = null;
    let categoryId: string | null = null;
    if (input.accountId) {
      account = await getAccountAccess(input.accountId, userId);
      if (account.account.family_id !== access.list.family_id) throw badRequest('PAYMENT_ACCOUNT_INVALID');
      if (!account.canEdit) throw forbidden(account.account.archived_at ? 'ACCOUNT_ARCHIVED' : 'ACCOUNT_READ_ONLY');
      categoryId = input.categoryId ?? (await listPaymentsRepository.settings(listId)).payment_category_id;
      if (!categoryId) throw badRequest('CATEGORY_REQUIRED');
      const category = await categoriesRepository.find(categoryId);
      if (!category || category.family_id !== access.list.family_id) throw badRequest('CATEGORY_NOT_FOUND');
      if (category.disabled_at) throw badRequest('CATEGORY_DISABLED');
    }
    const user = await usersRepository.findById(userId);
    const date = input.date ?? todayIn(user?.timezone ?? 'UTC');
    const movementId = account ? randomUUID() : null;
    const locale = user?.locale ?? 'es';
    // Cuenta en otra moneda: la tasa del día se trae antes (el total se calcula con las listas bloqueadas)
    const foreign = !!account && account.account.currency !== account.account.group_currency;
    const dayRate =
      foreign && !input.accountAmount ? await ratesService.rate(account!.account.currency, account!.account.group_currency, date) : null;
    if (foreign && !input.accountAmount && !dayRate) throw badRequest('RATE_UNAVAILABLE');

    // Artículos elegidos: se revisan todos antes de tocar nada; los sin precio o por comprar se marcan después
    const chosen = input.items ? await prepareItems(access, input.items, userId) : null;
    const lists = chosen ? [...new Set([listId, ...chosen.rows.map((r) => r.list_id)])] : [listId];
    const listNames = chosen ? chosen.listNames : [access.list.name];
    const extras: PaymentExtra[] = (input.extras ?? []).map((e) => ({ label: e.label.trim(), amount: r2(e.amount) }));
    if (chosen) await chosen.apply();

    const result = await withTransaction(async (conn) => {
      await listPaymentsRepository.lockLists(lists, conn);
      let items: { id: string; amount: number }[];
      if (chosen) {
        // Lo que entra de cada artículo se calcula con la lista bloqueada (nadie más lo está pagando)
        const fresh = await listPaymentsRepository.paymentItems(chosen.rows.map((r) => r.id), conn);
        items = fresh.filter((i) => i.pending > 0 || !i.linked).map((i) => ({ id: i.id, amount: r2(i.pending) }));
        if (!items.length && !extras.length && !input.total) throw badRequest('PAYMENT_NOTHING_PENDING');
      } else {
        items = await listPaymentsRepository.pendingItems(listId, conn);
      }
      const sum = r2(items.reduce((s, i) => s + i.amount, 0) + extras.reduce((s, e) => s + e.amount, 0));
      const total = input.total ? r2(input.total) : sum;
      // El total del recibo no se reparte entre los artículos: la diferencia queda como adicional
      if (Math.abs(total - sum) >= 0.01) extras.push({ label: null, amount: r2(total - sum), difference: true });
      // Con movimiento hace falta un monto; "No registrar" puede dar por pagados artículos sin precio
      if ((account ? total <= 0 : total < 0) || (!items.length && !extras.length)) throw badRequest('PAYMENT_NOTHING_PENDING');
      let number: number | null = null;
      if (account && movementId) {
        number = await accountsRepository.nextNumber(account.account.id, conn);
        // En otra moneda: lo que salió de la cuenta y la tasa que deja el equivalente igual al total del pago
        const paid = foreign ? (input.accountAmount ?? Math.max(0.01, r2(total / dayRate!))) : total;
        await movementsRepository.create(
          {
            id: movementId,
            accountId: account.account.id,
            number,
            kind: 'out',
            amount: paid,
            ...(foreign ? { rate: Math.round((total / paid) * 1e10) / 1e10, rateStatus: 'manual' as const } : {}),
            date,
            description: description(listNames, items.length, extras.filter((e) => !e.difference), locale),
            categoryId,
            userId,
          },
          conn,
        );
        await movementsRepository.addHistory(movementId, userId, 'created', null, conn);
      }
      await listPaymentsRepository.create(
        { id: paymentId, listId, movementId, accountId: account?.account.id ?? null, amount: total, registered: !!account, userId, extras },
        items,
        conn,
      );
      await listPaymentsRepository.remember(listId, account?.account.id ?? null, categoryId, conn);
      return { total, items: items.length, code: account ? code(account.account.prefix, number) : null };
    });
    if (account) financeAlerts.afterChange(access.list.family_id, [account.account.id], userId);
    return { id: paymentId, amount: result.total, items: result.items, movementCode: result.code };
  },

  /**
   * Se desmarcan artículos (o se reinicia la lista, itemIds null): lo que ya estaba en un pago con movimiento
   * se descuenta de ese movimiento; si el pago queda en cero, el movimiento se borra. Va en el historial del movimiento.
   * @returns cuántos movimientos cambiaron y cuántos se borraron (para el aviso)
   */
  async onItemsReset(listId: string, itemIds: string[] | null, userId: string, familyId: string) {
    const links = await listPaymentsRepository.links(listId, itemIds);
    if (!links.length) return { updated: 0, deleted: 0 };
    const byPayment = new Map<string, PendingLinks>();
    for (const l of links) {
      const entry = byPayment.get(l.payment_id) ?? { items: [], amount: 0, movementId: l.movement_id, movementAmount: l.movement_amount, movementRate: l.movement_rate, movementDeleted: !!l.movement_deleted, accountId: l.account_id };
      entry.items.push(l.item_id);
      entry.amount = r2(entry.amount + l.amount);
      byPayment.set(l.payment_id, entry);
    }
    let updated = 0;
    let deleted = 0;
    const accounts = new Set<string>();
    await withTransaction(async (conn) => {
      for (const [paymentId, p] of byPayment) {
        await listPaymentsRepository.removeItems(paymentId, p.items, p.amount, conn);
        if (!p.movementId || p.movementDeleted || p.movementAmount === null) continue;
        // Cuenta en otra moneda: lo que se descuenta va en su moneda, con la tasa del movimiento
        const next = r2(p.movementAmount - (p.movementRate ? p.amount / p.movementRate : p.amount));
        if (p.accountId) accounts.add(p.accountId);
        if (next <= 0) {
          await movementsRepository.setDeleted(p.movementId, true, userId, conn);
          await movementsRepository.addHistory(p.movementId, userId, 'deleted', { source: ['', 'list'] }, conn);
          deleted++;
        } else {
          await updateAmount(p.movementId, next, userId, conn);
          await movementsRepository.addHistory(p.movementId, userId, 'updated', { amount: [p.movementAmount, next] }, conn);
          updated++;
        }
      }
    });
    if (accounts.size) financeAlerts.afterChange(familyId, [...accounts], userId);
    return { updated, deleted };
  },
};

/** Listas de compras (con la opción "compras") del grupo donde la persona puede marcar: de ahí se pueden agregar artículos */
async function payableLists(familyId: string, userId: string) {
  const lists = await listsRepository.listForFamily(familyId, userId, false);
  return lists
    .filter((l) => l.features.includes('purchases') && l.type !== 'secret')
    .map((l) => ({ id: l.id, name: l.name, icon: l.icon }));
}

/**
 * Revisa los artículos elegidos (de esta lista o de otras listas de compras del grupo donde se puede marcar)
 * y prepara lo que hay que hacer con los que no tienen precio: poner su precio, o comprarlos si estaban por comprar.
 */
async function prepareItems(main: ListAccess, input: { id: string; price?: number | null }[], userId: string) {
  const ids = [...new Set(input.map((i) => i.id))];
  if (!ids.length) throw badRequest('PAYMENT_NOTHING_PENDING');
  const rows = await listPaymentsRepository.paymentItems(ids);
  if (rows.length !== ids.length) throw badRequest('PAYMENT_ITEM_NOT_FOUND');
  const accesses = new Map<string, ListAccess>([[main.list.id, main]]);
  for (const row of rows) {
    if (row.parent_id) throw badRequest('PAYMENT_ITEM_NOT_FOUND');
    if (!accesses.has(row.list_id)) {
      const access = await getAccess(row.list_id, userId).catch(() => null);
      if (!access || access.list.family_id !== main.list.family_id) throw badRequest('PAYMENT_ITEM_NOT_FOUND');
      if (!access.list.features.includes('purchases')) throw badRequest('PURCHASES_DISABLED');
      if (!access.canCheck) throw forbidden(access.list.archived_at ? 'LIST_ARCHIVED' : 'LIST_READ_ONLY');
      accesses.set(row.list_id, access);
    }
  }
  const price = new Map(input.map((i) => [i.id, i.price ?? null]));
  const listNames = [...new Set(rows.map((r) => r.list_id))].sort((a, b) => (a === main.list.id ? -1 : b === main.list.id ? 1 : 0)).map((id) => accesses.get(id)!.list.name);
  return {
    rows,
    listNames: listNames.includes(main.list.name) ? listNames : [main.list.name, ...listNames],
    /** Por comprar: se compra lo que falta (con su precio si lo hay); comprado sin precio: se le pone el precio */
    async apply() {
      for (const row of rows) {
        const p = price.get(row.id);
        const value = p && p > 0 ? r2(p) : null;
        if (!row.completed_at) {
          await itemsService.purchase(row.list_id, row.id, userId, { id: randomUUID(), amount: null, spent: value });
        } else if (value && row.pending <= 0) {
          await listPaymentsRepository.addSpent(row.id, value);
        }
      }
    },
  };
}

interface PendingLinks {
  items: string[];
  amount: number;
  movementId: string | null;
  movementAmount: number | null;
  movementRate: number | null;
  movementDeleted: boolean;
  accountId: string | null;
}

async function updateAmount(movementId: string, amount: number, userId: string, conn: Db) {
  await conn.query('UPDATE account_movements SET amount = $2, updated_by = $3, updated_at = now() WHERE id = $1', [movementId, amount, userId]);
}
