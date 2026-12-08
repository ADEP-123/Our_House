import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { scheduledService } from '../services/scheduled.service.js';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http-error.js';
import { calendarService } from '../services/calendar.service.js';
import { cardPaymentsService } from '../services/card-payments.service.js';
import { debtsService } from '../services/debts.service.js';
import { ratesService } from '../services/rates.service.js';
import { reopenDueItems } from '../services/repeat.service.js';
import { pushService } from '../services/push.service.js';
import { remindersService } from '../services/reminders.service.js';
import { wellnessPushService } from '../services/wellness-push.service.js';
import { challengesService } from '../services/challenges.service.js';

/** Solo quien tiene CRON_SECRET (el workflow de GitHub) puede disparar los envíos programados. */
function requireCronSecret(req: Request): void {
  if (!env.cronSecret) throw new HttpError(503, 'CRON_DISABLED');
  const given = Buffer.from(req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(env.cronSecret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new HttpError(401, 'UNAUTHENTICATED');
}

export const cronController = {
  async reminders(req: Request, res: Response): Promise<void> {
    requireCronSecret(req);
    // Lo que se repite sin fecha vuelve a pendiente cuando le toca
    await reopenDueItems();
    const reminders = await remindersService.run();
    // Finanzas: movimientos programados que tocan hoy y sus avisos previos
    const scheduled = await scheduledService.run().catch((err) => {
      console.error('[programados] proceso', err);
      return { scheduled: 0 };
    });
    // Moneda por cuenta: tasas que quedaron pendientes (hechas sin conexión o sin respuesta del servicio)
    await ratesService.ensure({}, 30).catch((err) => console.error('[tasas] repaso', err));
    // Tarjetas de crédito con pago pendiente
    const cards = await cardPaymentsService.run().catch((err) => {
      console.error('[pago tarjeta] proceso', err);
      return { cardReminders: 0 };
    });
    // Deudas que vencen pronto
    const debts = await debtsService.run().catch((err) => {
      console.error('[deudas] proceso', err);
      return { debtReminders: 0 };
    });
    await cardPaymentsService.reconcile().catch((err) => console.error('[calendario tarjeta] repaso', err));
    // De paso, el calendario: borra eventos de tareas eliminadas y reintenta lo que falló
    await calendarService.reconcile().catch((err) => console.error('[calendario] repaso', err));
    // Bienestar: entrenamiento, pesaje, agua, comidas, proteína y el resumen del domingo
    const wellness = await wellnessPushService.run().catch((err) => {
      console.error('[push bienestar] proceso', err);
      return { wellnessPush: 0 };
    });
    // Retos de grupo: aviso a la mitad y al cumplirse (con el logro)
    const challengeNotices = await challengesService.run().catch((err) => {
      console.error('[retos] proceso', err);
      return 0;
    });
    // Push que esperaban: los de horas de silencio y los de "Recordarme en 1 hora"
    const pushQueued = await pushService.flush().catch((err) => {
      console.error('[push] cola', err);
      return 0;
    });
    res.json({ ...reminders, ...scheduled, ...cards, ...debts, ...wellness, challengeNotices, pushQueued });
  },
};
