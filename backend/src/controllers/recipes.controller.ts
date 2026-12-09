import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { recipesService } from '../services/recipes.service.js';

const id = (req: Request) => String(req.params.recipeId);

export const recipesController = {
  async list(req: Request, res: Response): Promise<void> {
    res.json({ recipes: await recipesService.list(currentUserId(req)) });
  },

  async get(req: Request, res: Response): Promise<void> {
    res.json({ recipe: await recipesService.get(currentUserId(req), id(req)) });
  },

  async create(req: Request, res: Response): Promise<void> {
    res.status(201).json({ recipe: await recipesService.create(currentUserId(req), req.body) });
  },

  async update(req: Request, res: Response): Promise<void> {
    res.json({ recipe: await recipesService.update(currentUserId(req), id(req), req.body) });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await recipesService.remove(currentUserId(req), id(req));
    res.status(204).end();
  },

  async copy(req: Request, res: Response): Promise<void> {
    res.status(201).json({ recipe: await recipesService.copy(currentUserId(req), id(req)) });
  },
};
