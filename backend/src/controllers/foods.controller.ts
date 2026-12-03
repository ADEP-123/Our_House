import type { Request, Response } from 'express';
import { badRequest } from '../lib/http-error.js';
import { currentUserId } from '../middlewares/auth.js';
import { foodsService } from '../services/foods.service.js';

const id = (req: Request) => String(req.params.foodId);

export const foodsController = {
  async list(req: Request, res: Response): Promise<void> {
    res.json(await foodsService.list(currentUserId(req)));
  },

  async get(req: Request, res: Response): Promise<void> {
    res.json({ food: await foodsService.get(currentUserId(req), id(req)) });
  },

  async create(req: Request, res: Response): Promise<void> {
    res.status(201).json({ food: await foodsService.create(currentUserId(req), req.body) });
  },

  async update(req: Request, res: Response): Promise<void> {
    res.json({ food: await foodsService.update(currentUserId(req), id(req), req.body) });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await foodsService.remove(currentUserId(req), id(req));
    res.status(204).end();
  },

  async favorite(req: Request, res: Response): Promise<void> {
    res.json({ favorites: await foodsService.favorite(currentUserId(req), req.body.ref, req.body.on) });
  },

  async usda(req: Request, res: Response): Promise<void> {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2 || q.length > 80) throw badRequest('FOOD_QUERY_INVALID');
    res.json({ results: await foodsService.usda(q) });
  },
};
