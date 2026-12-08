import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { runInBackground } from '../lib/background.js';
import { RANGES, type ProgressRange } from '../lib/progress.js';
import { fitnessService } from '../services/fitness.service.js';
import { progressService } from '../services/progress.service.js';
import { wellnessPushService } from '../services/wellness-push.service.js';

/** Período del dashboard (3 meses si no viene o no es válido) */
const rangeOf = (q: unknown): ProgressRange => (typeof q === 'string' && Object.hasOwn(RANGES, q) ? (q as ProgressRange) : '3m');

type Me = Awaited<ReturnType<typeof fitnessService.me>>;

/** Con un pesaje nuevo, si llegó a la meta de peso, la celebración (una vez por objetivo) */
function celebrate(userId: string, me: Me): Me {
  const p = me.profile;
  if (p?.targetWeightKg != null && me.plan?.progress?.reached)
    runInBackground('push meta', () => wellnessPushService.goal(userId, `${p.goalStartedOn}:${p.targetWeightKg}`));
  return me;
}

export const fitnessController = {
  async progress(req: Request, res: Response): Promise<void> {
    res.json(await progressService.overview(currentUserId(req), rangeOf(req.query.range)));
  },

  async exerciseProgress(req: Request, res: Response): Promise<void> {
    res.json(await progressService.exercise(currentUserId(req), String(req.query.key ?? ''), rangeOf(req.query.range)));
  },

  async me(req: Request, res: Response): Promise<void> {
    res.json(await fitnessService.me(currentUserId(req)));
  },

  async saveProfile(req: Request, res: Response): Promise<void> {
    res.json(celebrate(currentUserId(req), await fitnessService.saveProfile(currentUserId(req), req.body)));
  },

  async addMeasurement(req: Request, res: Response): Promise<void> {
    res.status(201).json(celebrate(currentUserId(req), await fitnessService.addMeasurement(currentUserId(req), req.body)));
  },

  async updateMeasurement(req: Request, res: Response): Promise<void> {
    res.json(
      celebrate(currentUserId(req), await fitnessService.updateMeasurement(currentUserId(req), String(req.params.measurementId), req.body)),
    );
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
