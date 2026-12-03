import type { Request, Response } from 'express';
import { badRequest } from '../lib/http-error.js';
import { currentUserId } from '../middlewares/auth.js';
import { menuService } from '../services/menu.service.js';

const family = (req: Request) => String(req.params.familyId);
const isoDate = (v: unknown, code: string) => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw badRequest(code);
  return s;
};

export const menuController = {
  async week(req: Request, res: Response): Promise<void> {
    const start = req.query.start ? isoDate(req.query.start, 'MENU_DATE_INVALID') : null;
    res.json(await menuService.week(family(req), currentUserId(req), start));
  },

  async saveItem(req: Request, res: Response): Promise<void> {
    res.json(await menuService.saveItem(family(req), currentUserId(req), String(req.params.itemId), req.body));
  },

  async removeItem(req: Request, res: Response): Promise<void> {
    res.json(await menuService.removeItem(family(req), currentUserId(req), String(req.params.itemId)));
  },

  async setEats(req: Request, res: Response): Promise<void> {
    res.json(await menuService.setEats(family(req), currentUserId(req), String(req.params.itemId), req.body.eats));
  },

  async copyDay(req: Request, res: Response): Promise<void> {
    res.json(await menuService.copyDay(family(req), currentUserId(req), req.body.date));
  },

  async shopping(req: Request, res: Response): Promise<void> {
    const from = isoDate(req.query.from, 'MENU_DATE_INVALID');
    const to = isoDate(req.query.to, 'MENU_DATE_INVALID');
    if (to < from) throw badRequest('MENU_DATE_INVALID');
    res.json(await menuService.shopping(family(req), currentUserId(req), from, to));
  },

  async toList(req: Request, res: Response): Promise<void> {
    res.json(await menuService.toList(family(req), currentUserId(req), req.body));
  },
};
