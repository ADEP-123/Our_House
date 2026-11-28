import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { badRequest } from '../lib/http-error.js';
import { requireAuth } from '../middlewares/auth.js';
import { ratesService } from '../services/rates.service.js';

const query = z.object({
  from: z.string().regex(/^[A-Z]{3}$/),
  to: z.string().regex(/^[A-Z]{3}$/),
  date: z.iso.date().optional(),
});

/** GET /api/rates?from=USD&to=COP&date=AAAA-MM-DD → { from, to, date, rate } (rate null si el servicio no respondió) */
export const ratesRoutes = Router();
ratesRoutes.get('/', requireAuth, async (req: Request, res: Response) => {
  const q = query.safeParse(req.query);
  if (!q.success) throw badRequest('RATE_QUERY_INVALID');
  const date = q.data.date ?? new Date().toISOString().slice(0, 10);
  res.json({ from: q.data.from, to: q.data.to, date, rate: await ratesService.rate(q.data.from, q.data.to, date) });
});
