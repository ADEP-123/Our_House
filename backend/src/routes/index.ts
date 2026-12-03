import { Router } from 'express';
import { accountsRoutes, familyAccountsRoutes } from './accounts.routes.js';
import { categoriesRoutes, familyCategoriesRoutes } from './categories.routes.js';
import { cronController } from '../controllers/cron.controller.js';
import { authRoutes } from './auth.routes.js';
import { familiesRoutes, invitationsRoutes } from './families.routes.js';
import { googleRoutes } from './google.routes.js';
import { healthRoutes } from './health.routes.js';
import { familyActivityRoutes, familyListsRoutes, listsRoutes } from './lists.routes.js';
import { meRoutes } from './me.routes.js';
import { familySummaryRoutes } from './summary.routes.js';
import { familyFinanceIoRoutes } from './finance-io.routes.js';
import { familyScheduledRoutes, scheduledRoutes } from './scheduled.routes.js';
import { categoryBudgetRoute, familyBudgetsRoutes, familySavingsRoutes, savingsRoutes } from './savings.routes.js';
import { familyMovementsRoutes, movementsRoutes, transfersRoutes } from './movements.routes.js';
import { debtsRoutes, familyDebtsRoutes } from './debts.routes.js';
import { ratesRoutes } from './rates.routes.js';
import { fitnessRoutes } from './fitness.routes.js';
import { exercisesRoutes } from './exercises.routes.js';
import { foodsRoutes } from './foods.routes.js';
import { trainingRoutes } from './training.routes.js';

/** Punto único donde se registran las rutas de cada módulo (tareas, calendario, finanzas...). */
export const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/me', meRoutes);
apiRouter.use('/families/:familyId/lists', familyListsRoutes);
apiRouter.use('/families/:familyId/activity', familyActivityRoutes);
apiRouter.use('/families/:familyId/accounts', familyAccountsRoutes);
apiRouter.use('/families/:familyId/categories', familyCategoriesRoutes);
apiRouter.use('/families/:familyId/movement-suggestions', familyMovementsRoutes);
apiRouter.use('/families/:familyId/summary', familySummaryRoutes);
apiRouter.use('/families/:familyId/savings', familySavingsRoutes);
apiRouter.use('/families/:familyId/budgets', familyBudgetsRoutes);
apiRouter.use('/families/:familyId/scheduled', familyScheduledRoutes);
apiRouter.use('/families/:familyId/debts', familyDebtsRoutes);
apiRouter.use('/families/:familyId', familyFinanceIoRoutes);
apiRouter.use('/families', familiesRoutes);
apiRouter.use('/lists', listsRoutes);
apiRouter.use('/accounts', accountsRoutes);
apiRouter.use('/categories/:categoryId/budget', categoryBudgetRoute);
apiRouter.use('/categories', categoriesRoutes);
apiRouter.use('/savings', savingsRoutes);
apiRouter.use('/scheduled', scheduledRoutes);
apiRouter.use('/debts', debtsRoutes);
apiRouter.use('/rates', ratesRoutes);
apiRouter.use('/movements', movementsRoutes);
apiRouter.use('/transfers', transfersRoutes);
apiRouter.use('/invitations', invitationsRoutes);
apiRouter.use('/google', googleRoutes);
apiRouter.use('/fitness', fitnessRoutes);
apiRouter.use('/exercises', exercisesRoutes);
apiRouter.use('/foods', foodsRoutes);
apiRouter.use('/training', trainingRoutes);

// Tareas programadas (las dispara el workflow "Recordatorios" de GitHub cada hora)
apiRouter.post('/cron/reminders', cronController.reminders);
