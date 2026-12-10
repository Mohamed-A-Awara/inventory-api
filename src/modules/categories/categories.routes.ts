import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './categories.controller';

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth);

categoriesRouter.get('/', listHandler);
categoriesRouter.post('/', requireRole('admin', 'manager'), createHandler);
categoriesRouter.patch('/:id', requireRole('admin', 'manager'), updateHandler);
categoriesRouter.delete('/:id', requireRole('admin'), deleteHandler);
