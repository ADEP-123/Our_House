import { FamilyRole } from '../families/families.service';

export type AccountKind = 'bank' | 'cash' | 'credit' | 'savings';
export type ViewMode = 'family' | 'members' | 'private';
export type EditMode = 'roles' | 'members';

export interface Account {
  id: string;
  familyId: string;
  name: string;
  description: string | null;
  kind: AccountKind;
  prefix: string;
  /** Moneda de la cuenta (la del grupo si no tiene propia) */
  currency: string;
  /** Moneda del grupo */
  groupCurrency: string;
  /** Moneda propia elegida al crearla; null = la del grupo */
  ownCurrency: string | null;
  /** Tiene movimientos (aparte del saldo inicial): cambiar la moneda pide convertir los montos o solo cambiarla */
  hasMovements: boolean;
  /** Tasa de hoy a la moneda del grupo (1 en la del grupo; null si no hay servicio) */
  rateToday: number | null;
  balance: number;
  /** Solo tarjetas de crédito */
  credit: {
    limit: number;
    debt: number;
    available: number;
    overLimit: boolean;
    /** Día de pago de cada mes y día de corte (opcional) */
    paymentDay: number | null;
    cutDay: number | null;
  } | null;
  /** En tarjetas, la deuda inicial va en negativo. number: número del movimiento (para su ID visible) */
  opening: { amount: number; date: string; number: number } | null;
  /** Saldo · Ahorro · Disponible: lo apartado para proyectos de ahorro */
  savings: AccountSavings;
  /** Aviso cuando el disponible baja de este monto */
  lowBalanceThreshold: number | null;
  viewMode: ViewMode;
  editMode: EditMode;
  editRoles: FamilyRole[];
  viewers: string[];
  editors: string[];
  owner: { id: string; nickname: string | null } | null;
  archivedAt: string | null;
  createdAt: string;
  permissions: { canEdit: boolean; canAdmin: boolean; supervision: boolean };
}

export interface AccountSavings {
  total: number;
  available: number;
  projects: { id: string; name: string; icon: string; amount: number }[];
}

export interface FamilyAccounts {
  currency: string;
  accounts: Account[];
  /** Cuentas privadas de supervisados (solo líderes): sin nombre hasta confirmar el aviso */
  supervisedPrivate: { id: string; ownerNickname: string | null }[];
}

export interface AccountInput {
  id?: string;
  name: string;
  description: string | null;
  kind: AccountKind;
  prefix: string;
  creditLimit: number | null;
  /** Moneda propia (null = la del grupo) */
  currency?: string | null;
  /** Al cambiar la moneda de una cuenta con movimientos: convertir los montos con la tasa de hoy o solo cambiarla */
  currencyMode?: CurrencyMode;
  paymentDay?: number | null;
  cutDay?: number | null;
  opening: { amount: number; date: string } | null;
  viewMode: ViewMode;
  editMode: EditMode;
  editRoles: FamilyRole[];
  viewers: string[];
  editors: string[];
  lowBalanceThreshold?: number | null;
}

/** Categoría de los movimientos (el "Tipo" del Excel), del grupo */
export interface Category {
  id: string;
  name: string;
  icon: string;
  /** Uno de los colores de las listas */
  color: string;
  /** No se ofrece al crear movimientos; sigue en el resumen y los filtros */
  disabled: boolean;
  /** Movimientos con esta categoría */
  usage: number;
}

export interface FamilyCategories {
  canManage: boolean;
  categories: Category[];
}

export interface CategoryInput {
  name: string;
  icon: string;
  color: string;
}

/** Movimiento que usa una categoría (para elegir a dónde pasarlo al borrarla) */
export interface CategoryMovement {
  id: string;
  account: { id: string; name: string };
  code: string;
  kind: MovementKind;
  amount: number;
  date: string;
  description: string;
}

export type MovementKind = 'opening' | 'in' | 'out' | 'adjust' | 'transfer_in' | 'transfer_out';

/** Columnas de la tabla de una cuenta (cada persona puede ocultar las que quiera, menos la descripción) */
export type MovementColumn =
  'code' | 'date' | 'description' | 'category' | 'amount' | 'balance' | 'createdBy';

export interface Movement {
  id: string;
  /** ID visible: prefijo + número (T0001) */
  code: string;
  number: number;
  kind: MovementKind;
  amount: number;
  /** Con signo: las salidas en negativo */
  signedAmount: number;
  date: string;
  description: string;
  category: { id: string; name: string; icon: string; color: string } | null;
  createdBy: { id: string; nickname: string | null } | null;
  edited: boolean;
  /** Saldo de la cuenta hasta este movimiento */
  balance: number;
  createdAt: string;
  /** Hecho sin conexión: todavía no llegó al servidor (aún sin número) */
  pending?: boolean;
  /** Transferencia: la otra cuenta (nombre e ID solo si la persona la ve) */
  transfer?: {
    id: string;
    accountId: string | null;
    accountName: string | null;
    code: string | null;
  } | null;
  /** Salida pagada con el ahorro de un proyecto */
  savings?: { id: string; name: string | null; icon: string | null } | null;
  /** Creado por un movimiento programado */
  scheduled?: boolean;
  /** Creado con "Registrar pago" de una lista de compras */
  purchase?: boolean;
  /** Cuenta en otra moneda: tasa a la del grupo y cómo se obtuvo (pending = sin confirmar) */
  rate?: number | null;
  rateStatus?: RateStatus | null;
  /** Equivalente con signo en la moneda del grupo (null mientras no tenga tasa) */
  groupAmount?: number | null;
}

export type RateStatus = 'auto' | 'manual' | 'pending';

export type CurrencyMode = 'convert' | 'relabel';

/** Vista previa de cambiar la moneda de una cuenta (GET /api/accounts/:id/currency-change?to=) */
export interface CurrencyPreview {
  from: string;
  to: string;
  groupCurrency: string;
  /** Unidades de la moneda nueva por 1 de la actual, hoy; null sin servicio (no se puede convertir) */
  rate: number | null;
  hasMovements: boolean;
  balance: number;
  convertedBalance: number | null;
  saved: number;
  convertedSaved: number | null;
  creditLimit: number | null;
  convertedCreditLimit: number | null;
  movements: number;
  scheduled: number;
  savings: number;
}

/** Tasa del movimiento: escrita a mano o la última guardada sin conexión (pending, con su fecha y hora) */
export interface RateFields {
  rate?: number | null;
  rateStatus?: RateStatus;
  rateAt?: string | null;
}

/** Transferencia entre dos cuentas; los ids los genera el dispositivo (funciona sin conexión) */
export interface TransferInput {
  id: string;
  outId: string;
  inId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  /** Entre monedas distintas: lo que llega a la cuenta destino */
  toAmount?: number;
  date: string;
  description: string;
}

export interface AccountMovements {
  movements: Movement[];
  hiddenColumns: MovementColumn[];
}

export interface MovementInput {
  id?: string;
  kind: 'in' | 'out';
  amount: number;
  date: string;
  description: string;
  categoryId: string;
  /** Pagar con el ahorro de este proyecto (solo salidas) */
  savingsProjectId?: string | null;
}

/** Al crear o editar un movimiento de una cuenta en otra moneda */
export type MovementWithRate = MovementInput & RateFields;

export interface MovementSuggestion {
  description: string;
  kind: MovementKind;
  categoryId: string | null;
}

export interface MovementHistoryEntry {
  id: string;
  action: 'created' | 'updated' | 'deleted' | 'restored';
  changes: Partial<
    Record<'kind' | 'amount' | 'date' | 'description' | 'category' | 'rate', [unknown, unknown]>
  > | null;
  actor: { id: string; nickname: string | null } | null;
  at: string;
}

// ---------- Resumen ----------

export type SummaryFreq = 'week' | 'month' | 'quarter' | 'year';
export type SummaryView = 'combined' | 'separate' | 'both';

/** Lo que cada persona elige en el resumen (se recuerda en el servidor) */
export interface SummaryConfig {
  mode: 'month' | 'year' | 'range';
  /** AAAA-MM */
  month?: string;
  year?: number;
  from?: string;
  to?: string;
  freq: SummaryFreq;
  /** Vacío: todas las cuentas activas */
  accounts: string[];
  view: SummaryView;
  /** Vista "Por cuenta": las cuentas que se muestran (vacío o sin dato: la primera) */
  shown?: string[];
}

export interface SummaryFlow {
  income: number;
  expense: number;
  net: number;
  adjustments: number;
  transfersIn: number;
  transfersOut: number;
}

export interface SummaryPeriod extends SummaryFlow {
  start: string;
  end: string;
  /** Saldo al cierre del período */
  balance: number;
  categories: Record<string, { income: number; expense: number }>;
}

export interface SummaryBlock extends SummaryFlow {
  previous: SummaryFlow;
  openingBalance: number;
  closingBalance: number;
  categories: {
    id: string;
    name: string | null;
    icon: string | null;
    color: string | null;
    income: number;
    expense: number;
  }[];
  periods: SummaryPeriod[];
}

export interface Summary {
  currency: string;
  from: string;
  to: string;
  freq: SummaryFreq;
  previous: { from: string; to: string };
  available: { id: string; name: string; kind: AccountKind; archived: boolean }[];
  accounts: { id: string; name: string; kind: AccountKind }[];
  balances: { debt: number; real: number; complete: number };
  combined: SummaryBlock;
  byAccount: (SummaryBlock & { accountId: string })[];
}

// ---------- Importar / exportar (formato v1) ----------

export type IoKind = 'in' | 'out' | 'transfer' | 'opening' | 'adjust';

/** Lo que devuelve /export: movimientos de las cuentas elegidas, sus cuentas y las categorías */
export interface ExportData {
  currency: string;
  from: string | null;
  to: string | null;
  accounts: {
    name: string;
    prefix: string;
    kind: AccountKind;
    description: string | null;
    creditLimit: number | null;
    /** Moneda de la cuenta */
    currency?: string;
    balance: number;
    archived: boolean;
  }[];
  categories: { name: string; icon: string; color: string; active: boolean }[];
  movements: {
    code: string;
    /** null: la cuenta de origen de una transferencia que la persona no ve */
    account: string | null;
    date: string;
    description: string;
    category: string | null;
    kind: IoKind;
    amount: number;
    destination: string | null;
    /** Moneda de la cuenta, tasa a la del grupo (null en la misma moneda) y el equivalente */
    currency?: string;
    rate?: number | null;
    groupAmount?: number;
  }[];
}

export interface ImportAccountRow {
  row: number;
  name: string;
  prefix: string | null;
  kind: AccountKind;
  description: string | null;
  creditLimit: number | null;
  /** Moneda de la cuenta nueva; null = la del grupo */
  currency?: string | null;
}

export interface ImportCategoryRow {
  row: number;
  name: string;
  icon: string | null;
  color: string | null;
  active: boolean | null;
}

export interface ImportMovementRow {
  row: number;
  code: string | null;
  account: string;
  date: string;
  description: string;
  category: string | null;
  kind: IoKind;
  amount: number;
  destination: string | null;
  /** Tasa escrita en el archivo (cuentas en otra moneda); null = la del día */
  rate?: number | null;
}

export interface ImportPayload {
  accounts: ImportAccountRow[];
  categories: ImportCategoryRow[];
  movements: ImportMovementRow[];
}

export type ImportStatus = 'create' | 'update' | 'unchanged' | 'skipped' | 'error';

export interface ImportRowResult {
  row: number;
  status: ImportStatus;
  code?: string;
  params?: Record<string, string | number>;
  ref?: string;
  changes?: Record<string, [unknown, unknown]>;
}

export type ImportCounts = Record<ImportStatus, number>;

export interface ImportReport {
  dryRun: boolean;
  currency: string;
  counts: { accounts: ImportCounts; categories: ImportCounts; movements: ImportCounts };
  accounts: ImportRowResult[];
  categories: ImportRowResult[];
  movements: ImportRowResult[];
}

// ---------- Ahorros y presupuesto ----------

export interface SavingsProject {
  id: string;
  name: string;
  icon: string;
  goal: number | null;
  targetDate: string | null;
  closedAt: string | null;
  createdBy: { id: string; nickname: string | null } | null;
  canManage: boolean;
  /** Apartado hoy (sin lo gastado) */
  saved: number;
  /** Gastado del ahorro */
  spent: number;
  /**
   * accountId null: lo apartado en cuentas que la persona no ve. amount va en la moneda de la cuenta
   * (currency) y groupAmount en la del grupo con la tasa de hoy (moneda por cuenta).
   */
  accounts: { accountId: string | null; name: string | null; amount: number; currency?: string; groupAmount?: number }[];
}

export interface SavingsData {
  currency: string;
  projects: SavingsProject[];
  /** Cuentas donde se puede apartar (no tarjetas) */
  /** Saldo, ahorro y disponible en la moneda de cada cuenta (currency; rateToday a la del grupo) */
  accounts: {
    id: string;
    name: string;
    kind: AccountKind;
    currency?: string;
    rateToday?: number;
    balance: number;
    saved: number;
    available: number;
    canEdit: boolean;
  }[];
}

export interface SavingsProjectInput {
  id?: string;
  name: string;
  icon: string;
  goal: number | null;
  targetDate: string | null;
}

export interface SavingsHistoryEntry {
  kind: 'set_aside' | 'release' | 'spend';
  /** En la moneda de la cuenta (currency) */
  amount: number;
  currency?: string | null;
  account: { id: string; name: string } | null;
  actor: { id: string; nickname: string | null } | null;
  description: string | null;
  date: string | null;
  at: string;
}

export interface Budget {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  disabled: boolean;
  limit: number;
  spent: number;
  pct: number;
}

export interface BudgetsData {
  month: string;
  canManage: boolean;
  budgets: Budget[];
}

// ---------- Movimientos programados ----------

export type ScheduledKind = 'in' | 'out' | 'transfer' | 'set_aside';

export interface ScheduledRule {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  weekdays?: number[];
  /** Primera fecha (fija el día del mes o de la semana) */
  start: string;
  until?: string | null;
  count?: number | null;
}

export interface Scheduled {
  id: string;
  kind: ScheduledKind;
  account: { id: string; name: string };
  /** Transferencias: la cuenta destino (sin nombre si la persona no la ve) */
  toAccount: { id: string; name: string | null } | null;
  category: { id: string; name: string | null; icon: string | null; color: string | null } | null;
  project: { id: string; name: string | null; icon: string | null } | null;
  amount: number;
  description: string;
  mode: 'auto' | 'confirm';
  rule: ScheduledRule;
  nextDate: string | null;
  timesDone: number;
  remindDays: number | null;
  notifyDone: boolean;
  paused: { reason: 'manual' | 'archived' | 'permission' | 'missing' } | null;
  ended: boolean;
  canManage: boolean;
  createdBy: { id: string; nickname: string | null } | null;
}

export interface ScheduledPending {
  id: string;
  scheduleId: string;
  dueDate: string;
  amount: number | null;
}

export interface ScheduledData {
  currency: string;
  items: Scheduled[];
  pending: ScheduledPending[];
}

export interface ScheduledInput {
  id?: string;
  accountId: string;
  kind: ScheduledKind;
  toAccountId: string | null;
  savingsProjectId: string | null;
  categoryId: string | null;
  amount: number;
  description: string;
  mode: 'auto' | 'confirm';
  rule: ScheduledRule;
  remindDays: number | null;
  notifyDone: boolean;
}

export interface UpcomingItem {
  scheduleId: string;
  date: string;
  kind: ScheduledKind;
  amount: number;
  description: string;
  mode: 'auto' | 'confirm';
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
}

export interface ScheduledSuggestion {
  accountId: string;
  accountName: string;
  description: string;
  categoryId: string | null;
  amount: number;
  day: number;
  months: number;
}

// ---------- Deudas ----------

export type DebtDirection = 'owe' | 'owed';
export type DebtViewMode = 'family' | 'members' | 'private';

/** Una deuda: "Debo" (owe) o "Me deben" (owed) */
export interface Debt {
  id: string;
  familyId: string;
  direction: DebtDirection;
  title: string;
  description: string | null;
  counterparty: string;
  amount: number;
  /** Lo que falta */
  balance: number;
  /** Lo abonado */
  paid: number;
  /** Lo que se llegó a deber: monto inicial + aumentos − disminuciones */
  total: number;
  dueDate: string | null;
  installments: { each: number; paid: number; total: number } | null;
  interest: { rate: number; period: 'monthly' | 'annual' } | null;
  viewMode: DebtViewMode;
  viewers: string[];
  owner: { id: string; nickname: string | null } | null;
  createdAt: string;
  lastEntryAt: string | null;
  /** supervision: privada de un supervisado que un líder ve en modo lectura */
  permissions: { canEdit: boolean; canAdmin: boolean; supervision: boolean };
}

/** Tarjeta de crédito en Deudas (solo lectura): su deuda y cada mes */
export interface DebtCard {
  id: string;
  name: string;
  /** Moneda de la tarjeta: su deuda, cupo y meses van en ella */
  currency: string;
  /** Tasa de hoy a la moneda del grupo y la deuda convertida (la que suma en los totales) */
  rate: number;
  groupDebt: number;
  debt: number;
  limit: number;
  paymentDay: number | null;
  months: { month: string; purchases: number; payments: number; debt: number }[];
}

export interface DebtsData {
  currency: string;
  today: string;
  debts: Debt[];
  cards: DebtCard[];
  totals: { owe: number; owed: number; cards: number };
  /** Deuda al cierre de cada mes (los últimos 12); "owe" incluye las tarjetas */
  timeline: { month: string; owe: number; owed: number }[];
}

export interface DebtInput {
  id?: string;
  direction: DebtDirection;
  title: string;
  description: string | null;
  counterparty: string;
  amount: number;
  dueDate: string | null;
  installments: number | null;
  interestRate: number | null;
  interestPeriod: 'monthly' | 'annual' | null;
  viewMode: DebtViewMode;
  viewers: string[];
}

export type DebtEntryKind = 'payment' | 'increase' | 'decrease';

export interface DebtEntryInput {
  id?: string;
  kind: DebtEntryKind;
  amount: number;
  date: string;
  note: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  /** Cuenta en otra moneda: lo que sale de la cuenta en su moneda (la deuda recibe amount) */
  accountAmount?: number | null;
}

export interface DebtHistoryEntry {
  id: string;
  kind: DebtEntryKind | 'created';
  amount: number;
  date: string;
  note: string | null;
  by: { id: string; nickname: string | null } | null;
  movement: { id: string; accountId: string | null; accountName: string | null; code: string | null } | null;
}
