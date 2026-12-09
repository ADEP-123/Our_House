import { Router } from 'express';
import { z } from 'zod';
import { pushController } from '../controllers/push.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const subscription = z.strictObject({
  endpoint: z.url({ protocol: /^https$/, error: 'PUSH_SUBSCRIPTION_INVALID' }).max(1000, 'PUSH_SUBSCRIPTION_INVALID'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
  label: z.string().trim().min(1).max(60).catch('Navegador'),
});

/** /api/push: dispositivos con avisos, prueba y botones de las notificaciones */
export const pushRoutes = Router();
// El botón de una notificación llega desde el service worker: el id de un solo uso es la autorización
pushRoutes.get('/act/:actionId', checkIds, pushController.act);
pushRoutes.use(requireAuth);
pushRoutes.get('/config', pushController.config);
pushRoutes.get('/devices', pushController.devices);
pushRoutes.put('/devices', validateBody(subscription), pushController.subscribe);
pushRoutes.delete('/devices/:deviceId', checkIds, pushController.removeDevice);
pushRoutes.post('/test', validateBody(z.object({ locale: z.enum(['es', 'en']).optional() })), pushController.test);
