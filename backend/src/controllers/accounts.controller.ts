import type { Request, Response } from 'express';
import { badRequest } from '../lib/http-error.js';
import { currentUserId } from '../middlewares/auth.js';
import { accountsService } from '../services/accounts.service.js';

const accountId = (req: Request) => String(req.params.accountId);

export const accountsController = {
  async listForFamily(req: Request, res: Response): Promise<void> {
    const archived = req.query.archived === 'true';
    res.json(await accountsService.listForFamily(String(req.params.familyId), currentUserId(req), archived));
  },

  async create(req: Request, res: Response): Promise<void> {
    res.status(201).json({ account: await accountsService.create(String(req.params.familyId), currentUserId(req), req.body) });
  },

  async detail(req: Request, res: Response): Promise<void> {
    res.json({ account: await accountsService.detail(accountId(req), currentUserId(req), req.query.supervision === 'true') });
  },

  /** Vista previa de cambiar la moneda: ?to=USD */
  async currencyPreview(req: Request, res: Response): Promise<void> {
    const to = String(req.query.to ?? '');
    if (!/^[A-Z]{3}$/.test(to)) throw badRequest('CURRENCY_INVALID');
    res.json(await accountsService.currencyPreview(accountId(req), currentUserId(req), to));
  },

  async update(req: Request, res: Response): Promise<void> {
    res.json({ account: await accountsService.update(accountId(req), currentUserId(req), req.body) });
  },

  async archive(req: Request, res: Response): Promise<void> {
    res.json({ account: await accountsService.setArchived(accountId(req), currentUserId(req), true) });
  },

  async restore(req: Request, res: Response): Promise<void> {
    res.json({ account: await accountsService.setArchived(accountId(req), currentUserId(req), false) });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await accountsService.remove(accountId(req), currentUserId(req));
    res.status(204).end();
  },
};
