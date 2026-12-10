import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  balancesHandler,
  historyHandler,
  issueHandler,
  listHandler,
  lossHandler,
  returnHandler,
} from './custody.controller';

export const custodyRouter = Router();

custodyRouter.use(requireAuth);

custodyRouter.get('/', listHandler);
custodyRouter.get('/balances', balancesHandler);
custodyRouter.get('/:id/history', historyHandler);
custodyRouter.post('/', requirePermission('custody.manage'), issueHandler);
custodyRouter.post('/:id/return', requirePermission('custody.manage'), returnHandler);
custodyRouter.post('/:id/loss', requirePermission('custody.manage'), lossHandler);
