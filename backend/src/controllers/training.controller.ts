import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { runInBackground } from '../lib/background.js';
import { achievementsService } from '../services/achievements.service.js';
import { wellnessPushService } from '../services/wellness-push.service.js';
import { trainingSessionsService } from '../services/training-sessions.service.js';
import { trainingService } from '../services/training.service.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateParam = (v: unknown) => (typeof v === 'string' && DATE.test(v) ? v : undefined);
const sessionId = (req: Request) => String(req.params.sessionId);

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

  async sessions(req: Request, res: Response): Promise<void> {
    res.json(await trainingSessionsService.list(currentUserId(req), { from: dateParam(req.query.from), to: dateParam(req.query.to) }));
  },

  async session(req: Request, res: Response): Promise<void> {
    res.json({ session: await trainingSessionsService.get(currentUserId(req), sessionId(req)) });
  },

  async saveSession(req: Request, res: Response): Promise<void> {
    const userId = currentUserId(req);
    const session = await trainingSessionsService.save(userId, sessionId(req), req.body);
    if (session.records.length) runInBackground('push récord', () => wellnessPushService.session(userId, session));
    runInBackground('logros de la sesión', () => achievementsService.fromSession(userId, session));
    res.json({ session });
  },

  async removeSession(req: Request, res: Response): Promise<void> {
    await trainingSessionsService.remove(currentUserId(req), sessionId(req));
    res.status(204).end();
  },

  async last(req: Request, res: Response): Promise<void> {
    const keys = typeof req.query.exercises === 'string' ? req.query.exercises.split(',').filter(Boolean) : [];
    const except = typeof req.query.except === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.except) ? req.query.except : null;
    res.json({ last: await trainingSessionsService.last(currentUserId(req), keys, except) });
  },

  async week(req: Request, res: Response): Promise<void> {
    res.json(await trainingSessionsService.week(currentUserId(req)));
  },

  async progress(req: Request, res: Response): Promise<void> {
    res.json({ plan: await trainingService.progress(currentUserId(req), id(req), String(req.params.itemId), req.body) });
  },

  async notes(req: Request, res: Response): Promise<void> {
    res.json({ notes: await trainingSessionsService.notes(currentUserId(req)) });
  },

  async setNote(req: Request, res: Response): Promise<void> {
    res.json({ notes: await trainingSessionsService.setNote(currentUserId(req), req.body) });
  },

  async minimums(req: Request, res: Response): Promise<void> {
    res.json({ minimums: await trainingService.minimums(currentUserId(req)) });
  },

  async setMinimums(req: Request, res: Response): Promise<void> {
    res.json({ minimums: await trainingService.setMinimums(currentUserId(req), req.body.minimums) });
  },
};
