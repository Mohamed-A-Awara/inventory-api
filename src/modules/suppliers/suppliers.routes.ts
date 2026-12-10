import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './suppliers.controller';

export const suppliersRouter = Router();

suppliersRouter.use(requireAuth);

suppliersRouter.get('/', listHandler);
suppliersRouter.post('/', requireRole('admin', 'manager'), createHandler);
suppliersRouter.patch('/:id', requireRole('admin', 'manager'), updateHandler);
suppliersRouter.delete('/:id', requireRole('admin'), deleteHandler);
