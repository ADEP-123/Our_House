import type { Request, Response } from 'express';
import { badRequest } from '../lib/http-error.js';
import { currentUserId } from '../middlewares/auth.js';
import { nutritionService } from '../services/nutrition.service.js';
import { achievementsService } from '../services/achievements.service.js';
import { wellnessPushService } from '../services/wellness-push.service.js';
import { runInBackground } from '../lib/background.js';

const date = (req: Request) => {
  const d = String(req.params.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) throw badRequest('NUTRITION_DATE_INVALID');
  return d;
};

export const nutritionController = {
  async day(req: Request, res: Response): Promise<void> {
    res.json(await nutritionService.day(currentUserId(req), date(req)));
  },

  async saveDay(req: Request, res: Response): Promise<void> {
    res.json({ day: await nutritionService.saveDay(currentUserId(req), date(req), req.body) });
  },

  async summary(req: Request, res: Response): Promise<void> {
    res.json(await nutritionService.summary(currentUserId(req), req.query.range === 'month' ? 'month' : 'week'));
  },

  async saveEntry(req: Request, res: Response): Promise<void> {
    const userId = currentUserId(req);
    const entry = await nutritionService.saveEntry(userId, { ...req.body, id: String(req.params.entryId) });
    runInBackground('logro días anotando', () => achievementsService.fromLog(userId));
    res.json({ entry });
  },

  async removeEntry(req: Request, res: Response): Promise<void> {
    await nutritionService.removeEntry(currentUserId(req), String(req.params.entryId));
    res.status(204).end();
  },

  async settings(req: Request, res: Response): Promise<void> {
    res.json(await nutritionService.settings(currentUserId(req)));
  },

  async saveSettings(req: Request, res: Response): Promise<void> {
    res.json(await nutritionService.saveSettings(currentUserId(req), req.body));
  },

  async share(req: Request, res: Response): Promise<void> {
    const userId = currentUserId(req);
    const { created, dish } = await nutritionService.share(userId, req.body);
    runInBackground('push comida familiar', () => wellnessPushService.familyMeal(userId, created, dish));
    res.status(204).end();
  },

  async answerShare(req: Request, res: Response): Promise<void> {
    res.json(await nutritionService.answerShare(currentUserId(req), String(req.params.shareId), req.body));
  },

  async savedMeals(req: Request, res: Response): Promise<void> {
    res.json({ savedMeals: await nutritionService.savedMeals(currentUserId(req)) });
  },

  async saveSavedMeal(req: Request, res: Response): Promise<void> {
    res.json({ savedMeals: await nutritionService.saveSavedMeal(currentUserId(req), String(req.params.mealId), req.body) });
  },

  async removeSavedMeal(req: Request, res: Response): Promise<void> {
    res.json({ savedMeals: await nutritionService.removeSavedMeal(currentUserId(req), String(req.params.mealId)) });
  },
};
