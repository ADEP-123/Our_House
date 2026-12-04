import type { Request, Response } from 'express';
import { currentUserId } from '../middlewares/auth.js';
import { pushService } from '../services/push.service.js';

const view = (d: Awaited<ReturnType<typeof pushService.devices>>[number]) => ({
  id: d.id,
  label: d.label,
  endpoint: d.endpoint,
  createdAt: d.created_at,
  lastSeenAt: d.last_seen_at,
});

export const pushController = {
  config(_req: Request, res: Response): void {
    res.json(pushService.config());
  },

  async devices(req: Request, res: Response): Promise<void> {
    res.json({ devices: (await pushService.devices(currentUserId(req))).map(view) });
  },

  async subscribe(req: Request, res: Response): Promise<void> {
    const { endpoint, keys, label } = req.body;
    await pushService.subscribe(currentUserId(req), { endpoint, p256dh: keys.p256dh, auth: keys.auth, label });
    await pushController.devices(req, res);
  },

  async removeDevice(req: Request, res: Response): Promise<void> {
    await pushService.removeDevice(currentUserId(req), String(req.params.deviceId));
    await pushController.devices(req, res);
  },

  async test(req: Request, res: Response): Promise<void> {
    const userId = currentUserId(req);
    const es = req.body?.locale !== 'en';
    const sent = await pushService.send(userId, {
      type: 'test',
      title: 'Our House',
      body: es ? 'Así se ven tus avisos. ¡Listo!' : 'This is how your notifications look. All set!',
      url: '/perfil#notificaciones',
    });
    res.json({ sent });
  },

  /** Botón de una notificación (sin sesión: el id es de un solo uso) */
  async act(req: Request, res: Response): Promise<void> {
    await pushService.act(String(req.params.actionId));
    res.status(204).end();
  },
};
