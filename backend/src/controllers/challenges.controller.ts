import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { challengesService } from '../services/challenges.service.js';

const family = (req: Request) => String(req.params.familyId);
const id = (req: Request) => String(req.params.challengeId);

export const challengesController = {
  async list(req: Request, res: Response): Promise<void> {
    res.json(await challengesService.list(family(req), currentUserId(req)));
  },

  async save(req: Request, res: Response): Promise<void> {
    res.json(await challengesService.save(family(req), currentUserId(req), id(req), req.body));
  },

  async remove(req: Request, res: Response): Promise<void> {
    res.json(await challengesService.remove(family(req), currentUserId(req), id(req)));
  },

  async join(req: Request, res: Response): Promise<void> {
    res.json(await challengesService.join(family(req), currentUserId(req), id(req), req.body.joined));
  },
};
