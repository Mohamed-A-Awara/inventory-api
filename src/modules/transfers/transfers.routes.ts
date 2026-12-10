import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  cancelHandler,
  createHandler,
  getHandler,
  listHandler,
  receiveHandler,
  sendHandler,
} from './transfers.controller';

export const transfersRouter = Router();

transfersRouter.use(requireAuth);

transfersRouter.get('/', listHandler);
transfersRouter.get('/:id', getHandler);
transfersRouter.post('/', requirePermission('stock.transfer'), createHandler);
transfersRouter.post('/:id/send', requirePermission('stock.transfer'), sendHandler);
transfersRouter.post('/:id/receive', requirePermission('stock.transfer'), receiveHandler);
transfersRouter.post('/:id/cancel', requirePermission('stock.transfer'), cancelHandler);
