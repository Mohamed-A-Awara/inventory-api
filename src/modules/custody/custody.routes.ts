import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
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
custodyRouter.post('/', requireRole('admin', 'manager'), issueHandler);
custodyRouter.post('/:id/return', requireRole('admin', 'manager'), returnHandler);
custodyRouter.post('/:id/loss', requireRole('admin', 'manager'), lossHandler);
