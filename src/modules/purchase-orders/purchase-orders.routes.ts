import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  getHandler,
  listHandler,
  receiveHandler,
  statusHandler,
} from './purchase-orders.controller';

export const purchaseOrdersRouter = Router();

// Buying stock is a manager and admin job; cashiers do not see orders at all.
purchaseOrdersRouter.use(requireAuth, requireRole('admin', 'manager'));

purchaseOrdersRouter.get('/', listHandler);
purchaseOrdersRouter.get('/:id', getHandler);
purchaseOrdersRouter.post('/', createHandler);
purchaseOrdersRouter.patch('/:id/status', statusHandler);
purchaseOrdersRouter.post('/:id/receive', receiveHandler);
