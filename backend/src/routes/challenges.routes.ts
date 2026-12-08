import { Router } from 'express';
import { z } from 'zod';
import { challengesController } from '../controllers/challenges.controller.js';
import { checkIds } from '../lib/route-ids.js';
import { CHALLENGE_METRICS } from '../repositories/challenges.repository.js';
import { requireAuth } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const date = z.iso.date('CHALLENGE_DATE_INVALID');

const challenge = z.strictObject({
  title: z.string().trim().min(1, 'CHALLENGE_TITLE_REQUIRED').max(60, 'CHALLENGE_TITLE_TOO_LONG'),
  metric: z.enum(CHALLENGE_METRICS, 'CHALLENGE_METRIC_INVALID'),
  target: z.int('CHALLENGE_TARGET_INVALID').min(1, 'CHALLENGE_TARGET_INVALID').max(100000, 'CHALLENGE_TARGET_INVALID'),
  startsOn: date,
  endsOn: date,
});

/** /api/families/:familyId/challenges: retos de grupo (los líderes crean, cambian y borran; cada quien se sale o se une) */
export const familyChallengesRoutes = Router({ mergeParams: true });
familyChallengesRoutes.use(requireAuth, checkIds);
familyChallengesRoutes.get('/', challengesController.list);
const one = Router({ mergeParams: true });
familyChallengesRoutes.use('/:challengeId', checkIds, one);
one.put('/', validateBody(challenge), challengesController.save);
one.delete('/', challengesController.remove);
one.put('/joined', validateBody(z.strictObject({ joined: z.boolean() })), challengesController.join);
