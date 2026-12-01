import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { trainingService } from '../services/training.service.js';

const id = (req: Request) => String(req.params.planId);

export const trainingController = {
  async list(req: Request, res: Response): Promise<void> {
    res.json(await trainingService.list(currentUserId(req)));
  },

  async get(req: Request, res: Response): Promise<void> {
    res.json({ plan: await trainingService.get(currentUserId(req), id(req)) });
  },

  async create(req: Request, res: Response): Promise<void> {
    res.status(201).json({ plan: await trainingService.create(currentUserId(req), req.body) });
  },

  async update(req: Request, res: Response): Promise<void> {
    res.json({ plan: await trainingService.update(currentUserId(req), id(req), req.body) });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await trainingService.remove(currentUserId(req), id(req));
    res.status(204).end();
  },

  async activate(req: Request, res: Response): Promise<void> {
    res.json({ plan: await trainingService.activate(currentUserId(req), id(req)) });
  },

  async duplicate(req: Request, res: Response): Promise<void> {
    res.status(201).json({ plan: await trainingService.duplicate(currentUserId(req), id(req)) });
  },

  async deload(req: Request, res: Response): Promise<void> {
    res.json({ plan: await trainingService.deload(currentUserId(req), id(req), req.body.on) });
  },

  async shared(req: Request, res: Response): Promise<void> {
    res.json({ plans: await trainingService.shared(currentUserId(req)) });
  },

  async copy(req: Request, res: Response): Promise<void> {
    res.status(201).json(await trainingService.copy(currentUserId(req), id(req)));
  },

  async applyProgram(req: Request, res: Response): Promise<void> {
    res.status(201).json(await trainingService.applyProgram(currentUserId(req), req.body));
  },

  async settings(req: Request, res: Response): Promise<void> {
    res.json(await trainingService.settings(currentUserId(req)));
  },

  async setSettings(req: Request, res: Response): Promise<void> {
    res.json(await trainingService.setSettings(currentUserId(req), req.body));
  },

  async minimums(req: Request, res: Response): Promise<void> {
    res.json({ minimums: await trainingService.minimums(currentUserId(req)) });
  },

  async setMinimums(req: Request, res: Response): Promise<void> {
    res.json({ minimums: await trainingService.setMinimums(currentUserId(req), req.body.minimums) });
  },
};
