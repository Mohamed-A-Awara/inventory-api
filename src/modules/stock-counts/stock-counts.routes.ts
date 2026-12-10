import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  closeHandler,
  createHandler,
  getHandler,
  linesHandler,
  listHandler,
  warehouseProductsHandler,
} from './stock-counts.controller';

export const stockCountsRouter = Router();

stockCountsRouter.use(requireAuth);

stockCountsRouter.get('/', listHandler);
stockCountsRouter.get('/warehouse/:warehouse/products', warehouseProductsHandler);
stockCountsRouter.get('/:id', getHandler);
stockCountsRouter.post('/', requirePermission('stock.count'), createHandler);
stockCountsRouter.patch('/:id/lines', requirePermission('stock.count'), linesHandler);
stockCountsRouter.post('/:id/close', requirePermission('stock.count'), closeHandler);
