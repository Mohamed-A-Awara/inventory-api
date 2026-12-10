import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  cancelHandler,
  completeHandler,
  createHandler,
  getHandler,
  listHandler,
} from './supplier-returns.controller';

export const supplierReturnsRouter = Router();

supplierReturnsRouter.use(requireAuth);

supplierReturnsRouter.get('/', listHandler);
supplierReturnsRouter.get('/:id', getHandler);
supplierReturnsRouter.post('/', requirePermission('purchase.manage'), createHandler);
supplierReturnsRouter.post('/:id/complete', requirePermission('purchase.manage'), completeHandler);
supplierReturnsRouter.post('/:id/cancel', requirePermission('purchase.manage'), cancelHandler);
