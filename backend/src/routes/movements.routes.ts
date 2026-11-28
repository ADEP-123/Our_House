import { Router } from 'express';
import { z } from 'zod';
import { movementsController, transfersController } from '../controllers/movements.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import { MOVEMENT_COLUMNS } from '../services/movements.service.js';

const MAX_MONEY = 100_000_000_000;
const amount = z.number('MOVEMENT_AMOUNT_INVALID').positive('MOVEMENT_AMOUNT_INVALID').max(MAX_MONEY, 'MOVEMENT_AMOUNT_INVALID');
const description = z.string().trim().min(1, 'MOVEMENT_DESCRIPTION_REQUIRED').max(200, 'MOVEMENT_DESCRIPTION_TOO_LONG');
const date = z.iso.date('MOVEMENT_DATE_INVALID');
/** Cuenta en otra moneda: tasa a la moneda del grupo (opcional; sin ella se usa la del día) */
const rateFields = {
  rate: z.number('RATE_INVALID').positive('RATE_INVALID').max(1e9, 'RATE_INVALID').nullable().optional(),
  rateStatus: z.enum(['auto', 'manual', 'pending'], 'RATE_INVALID').nullable().optional(),
  rateAt: z.iso.datetime({ offset: true }).nullable().optional(),
};

/** Se montan dentro de /api/accounts/:accountId */
export function mountAccountMovements(account: Router): void {
  account.get('/movements', movementsController.listForAccount);
  account.post(
    '/movements',
    validateBody(
      z.strictObject({
        id: z.uuid().optional(),
        kind: z.enum(['in', 'out'], 'MOVEMENT_KIND_INVALID'),
        amount,
        date,
        description,
        categoryId: z.uuid('CATEGORY_REQUIRED'),
        savingsProjectId: z.uuid('SAVINGS_NOT_FOUND').nullable().optional(),
        ...rateFields,
      }),
    ),
    movementsController.create,
  );
  account.post(
    '/adjust',
    validateBody(
      z.strictObject({
        id: z.uuid().optional(),
        balance: z.number('BALANCE_INVALID').min(-MAX_MONEY, 'BALANCE_INVALID').max(MAX_MONEY, 'BALANCE_INVALID'),
        date,
        description,
        // Con categoría, la diferencia se registra como gasto o ingreso de esa categoría
        categoryId: z.uuid('CATEGORY_NOT_FOUND').nullable().optional(),
      }),
    ),
    movementsController.adjust,
  );
  account.put(
    '/prefs',
    validateBody(z.strictObject({ hiddenColumns: z.array(z.enum(MOVEMENT_COLUMNS)).max(MOVEMENT_COLUMNS.length).transform((c) => [...new Set(c)]) })),
    movementsController.setPrefs,
  );
}

/** /api/families/:familyId/movement-suggestions?q= */
export const familyMovementsRoutes = Router({ mergeParams: true });
familyMovementsRoutes.use(requireAuth, checkIds);
familyMovementsRoutes.get('/', movementsController.suggestions);

/** /api/movements/:movementId */
export const movementsRoutes = Router();
movementsRoutes.use(requireAuth);
const movement = Router({ mergeParams: true });
movementsRoutes.use('/:movementId', checkIds, movement);

movement.patch(
  '/',
  validateBody(
    z
      .strictObject({
        kind: z.enum(['in', 'out'], 'MOVEMENT_KIND_INVALID'),
        // Los ajustes llevan signo: aquí se acepta cualquier número distinto de cero y el servicio valida según el tipo
        amount: z.number('MOVEMENT_AMOUNT_INVALID').min(-MAX_MONEY, 'MOVEMENT_AMOUNT_INVALID').max(MAX_MONEY, 'MOVEMENT_AMOUNT_INVALID'),
        date,
        description,
        categoryId: z.uuid('CATEGORY_REQUIRED'),
        savingsProjectId: z.uuid('SAVINGS_NOT_FOUND').nullable().optional(),
        ...rateFields,
      })
      .partial(),
  ),
  movementsController.update,
);
movement.delete('/', movementsController.remove);
movement.post('/restore', movementsController.restore);
movement.get('/history', movementsController.history);

/** /api/transfers — entre dos cuentas del grupo (también el pago de una tarjeta) */
export const transfersRoutes = Router();
transfersRoutes.use(requireAuth);
transfersRoutes.post(
  '/',
  validateBody(
    z.strictObject({
      id: z.uuid().optional(),
      outId: z.uuid().optional(),
      inId: z.uuid().optional(),
      fromAccountId: z.uuid('TRANSFER_ACCOUNT_REQUIRED'),
      toAccountId: z.uuid('TRANSFER_ACCOUNT_REQUIRED'),
      amount,
      /** Entre cuentas de monedas distintas: lo que entra en la de destino (sin él, se convierte con la tasa del día) */
      toAmount: amount.nullable().optional(),
      date,
      description,
    }),
  ),
  transfersController.create,
);
