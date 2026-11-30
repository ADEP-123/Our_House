import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { exercisesService } from '../services/exercises.service.js';

const id = (req: Request) => String(req.params.exerciseId);

export const exercisesController = {
  async list(req: Request, res: Response): Promise<void> {
    res.json({ exercises: await exercisesService.list(currentUserId(req)) });
  },

  async get(req: Request, res: Response): Promise<void> {
    res.json({ exercise: await exercisesService.get(currentUserId(req), id(req)) });
  },

  async create(req: Request, res: Response): Promise<void> {
    res.status(201).json({ exercise: await exercisesService.create(currentUserId(req), req.body) });
  },

  async update(req: Request, res: Response): Promise<void> {
    res.json({ exercise: await exercisesService.update(currentUserId(req), id(req), req.body) });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await exercisesService.remove(currentUserId(req), id(req));
    res.status(204).end();
  },
};
