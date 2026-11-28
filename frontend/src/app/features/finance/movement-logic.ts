import { Account, Movement, MovementColumn, MovementKind } from './finance.models';

/** Monto con signo: salidas (también la salida de una transferencia) en negativo */
export const signOf = (kind: MovementKind, amount: number): number =>
  kind === 'out' || kind === 'transfer_out'
    ? -Math.abs(amount)
    : kind === 'in' || kind === 'transfer_in'
      ? Math.abs(amount)
      : amount;

/** Valor del filtro de categoría que muestra solo las transferencias */
export const TRANSFERS_FILTER = '__transfers';

/** Columnas en el orden en que se muestran; la descripción no se puede ocultar */
export const MOVEMENT_COLUMNS: MovementColumn[] = [
  'code',
  'date',
  'description',
  'category',
  'amount',
  'balance',
  'createdBy',
];
export const HIDEABLE_COLUMNS = MOVEMENT_COLUMNS.filter((c) => c !== 'description');

/**
 * Monto escrito por la persona: un número ("1.234,56", "$ 20") o una cuenta con + − × ÷ y paréntesis
 * ("12500+3000-500", "3x20.000", "(10+5)/2"). Cada número se lee con `parseNumber`.
 * Devuelve null si no es un número o la cuenta no se puede hacer (incompleta, división por cero).
 */
export function parseAmount(text: string, locale = 'es'): number | null {
  const s = normalizeExpression(text);
  const tokens = s.match(/[\d.,]+|[-+*/()]/g);
  if (!tokens) return null;
  let i = 0;
  const sum = (): number | null => {
    let value = product();
    while (value !== null && (tokens[i] === '+' || tokens[i] === '-')) {
      const op = tokens[i++];
      const right = product();
      value = right === null ? null : op === '+' ? value + right : value - right;
    }
    return value;
  };
  const product = (): number | null => {
    let value = factor();
    while (value !== null && (tokens[i] === '*' || tokens[i] === '/')) {
      const op = tokens[i++];
      const right = factor();
      value = right === null || (op === '/' && right === 0) ? null : op === '*' ? value * right : value / right;
    }
    return value;
  };
  const factor = (): number | null => {
    const t = tokens[i++];
    if (t === '-' || t === '+') {
      const value = factor();
      return value === null ? null : t === '-' ? -value : value;
    }
    if (t === '(') {
      const value = sum();
      return tokens[i++] === ')' ? value : null;
    }
    return t && /\d/.test(t) ? parseNumber(t, locale) : null;
  };
  const value = sum();
  return value === null || i !== tokens.length || !Number.isFinite(value)
    ? null
    : Math.round(value * 100) / 100;
}

/** Deja solo cifras, separadores, operadores y paréntesis; × ÷ x − pasan a * / * - */
function normalizeExpression(text: string): string {
  return text
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/([\d)])\s*[xX]\s*(?=[\d(])/g, '$1*')
    .replace(/[^\d.,+\-*/()]/g, '');
}

/** El texto es una cuenta (no solo un número con signo): se puede mostrar su resultado */
export const isExpression = (text: string): boolean => /[\d)][-+*/]|[()]/.test(normalizeExpression(text));

/**
 * Un número sin signo: "1234.5", "1234,5", "1.234,56", "1,234.56".
 * - Con punto y coma, el último es el decimal.
 * - Si un separador se repite ("1.234.567"), es de miles.
 * - Uno solo seguido de exactamente 3 cifras ("1.500" o "1,500") es ambiguo: decide el idioma
 *   (en español el punto es de miles; en inglés, la coma). Con 1, 2 o más de 3 cifras es decimal.
 */
function parseNumber(text: string, locale: string): number | null {
  let s = text;
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  if (dots && commas) {
    const decimal = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    s = s
      .split(decimal === '.' ? ',' : '.')
      .join('')
      .replace(decimal, '.');
  } else if (dots + commas > 1) {
    s = s.split(dots ? '.' : ',').join('');
  } else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    const thousandsSep = locale.startsWith('en') ? ',' : '.';
    const isThousands = sep === thousandsSep && /^\d{1,3}[.,]\d{3}$/.test(s);
    s = isThousands ? s.replace(sep, '') : s.replace(sep, '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Tasa de cambio escrita (hasta 10 decimales, con las mismas reglas de separadores que los montos); null si no es válida */
export function parseRate(text: string, locale = 'es'): number | null {
  const t = text.trim();
  if (!/^[\d.,]+$/.test(t)) return null;
  const n = parseNumber(t, locale);
  return n && n > 0 ? Math.round(n * 1e10) / 1e10 : null;
}

/** Tasa para un campo editable: sin miles y con la coma decimal en español ("4200" o "0,000238") */
export function rateForInput(n: number, locale = 'es'): string {
  const text = String(Math.round(n * 1e10) / 1e10);
  return locale.startsWith('en') ? text : text.replace('.', ',');
}

/** Número para mostrar en un campo editable: sin miles y con la coma decimal en español ("1552,25") */
export function amountForInput(n: number, locale = 'es'): string {
  const text = String(Math.round(n * 100) / 100);
  return locale.startsWith('en') ? text : text.replace('.', ',');
}

export interface MovementFilters {
  text: string;
  categoryId: string;
  kind: 'all' | 'in' | 'out';
  from: string;
  to: string;
}

export const EMPTY_FILTERS: MovementFilters = {
  text: '',
  categoryId: '',
  kind: 'all',
  from: '',
  to: '',
};

export const hasFilters = (f: MovementFilters): boolean =>
  !!(f.text.trim() || f.categoryId || f.kind !== 'all' || f.from || f.to);

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Movimientos que cumplen los filtros y sus totales.
 * Entradas: lo que sube el saldo (entradas, saldo inicial y ajustes positivos); salidas: lo que lo baja.
 */
export function filterMovements(list: Movement[], f: MovementFilters) {
  const text = fold(f.text.trim());
  const rows = list.filter((m) => {
    if (text && !fold(`${m.description} ${m.code} ${m.category?.name ?? ''}`).includes(text))
      return false;
    if (f.categoryId === TRANSFERS_FILTER) {
      if (!m.transfer) return false;
    } else if (f.categoryId && m.category?.id !== f.categoryId) return false;
    if (f.kind === 'in' && m.signedAmount <= 0) return false;
    if (f.kind === 'out' && m.signedAmount >= 0) return false;
    if (f.from && m.date < f.from) return false;
    if (f.to && m.date > f.to) return false;
    return true;
  });
  let income = 0;
  let expense = 0;
  for (const m of rows) {
    if (m.signedAmount > 0) income += m.signedAmount;
    else expense -= m.signedAmount;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    rows,
    totals: {
      count: rows.length,
      income: r2(income),
      expense: r2(expense),
      net: r2(income - expense),
    },
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Saldo acumulado con las mismas reglas del servidor: por fecha, luego por creación y número.
 * Se usa para la copia local cuando se agrega, edita o borra sin conexión.
 */
export function recomputeBalances(list: Movement[]): Movement[] {
  const sorted = [...list].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.number - b.number,
  );
  let running = 0;
  return sorted.map((m) => {
    running = r2(running + m.signedAmount);
    return { ...m, balance: running };
  });
}

/** La cuenta con su saldo nuevo (y la deuda y el disponible si es tarjeta) */
export function withBalance(account: Account, balance: number): Account {
  const b = r2(balance);
  if (!account.credit) return { ...account, balance: b };
  const debt = r2(Math.max(0, -b));
  const limit = account.credit.limit;
  return {
    ...account,
    balance: b,
    credit: { ...account.credit, limit, debt, available: r2(limit - debt), overLimit: debt > limit },
  };
}
