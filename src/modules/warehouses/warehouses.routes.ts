import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './warehouses.controller';

export const warehousesRouter = Router();

warehousesRouter.use(requireAuth);

warehousesRouter.get('/', listHandler);
warehousesRouter.post('/', requireRole('admin', 'manager'), createHandler);
warehousesRouter.patch('/:id', requireRole('admin', 'manager'), updateHandler);
warehousesRouter.delete('/:id', requireRole('admin'), deleteHandler);
