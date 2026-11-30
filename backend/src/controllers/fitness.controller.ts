import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { fitnessService } from '../services/fitness.service.js';

export const fitnessController = {
  async me(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.me(currentUserId(req)));
  },

  async saveProfile(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.saveProfile(currentUserId(req), req.body));
  },

  async addMeasurement(req: Request, res: Response): Promise<void> {
    res.status(201).json(await fitnessService.addMeasurement(currentUserId(req), req.body));
  },

  async updateMeasurement(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.updateMeasurement(currentUserId(req), String(req.params.measurementId), req.body));
  },

  async deleteMeasurement(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.deleteMeasurement(currentUserId(req), String(req.params.measurementId)));
  },

  async people(req: Request, res: Response): Promise<void> {
    res.json({ people: await fitnessService.people(currentUserId(req)) });
  },

  async person(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.person(currentUserId(req), String(req.params.userId)));
  },
};
