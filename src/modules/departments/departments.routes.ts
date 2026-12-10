import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './departments.controller';

export const departmentsRouter = Router();

departmentsRouter.use(requireAuth);

// Everyone can see the shape of the place; HR, managers and admins change it.
departmentsRouter.get('/', listHandler);
departmentsRouter.post('/', requireRole('admin', 'manager', 'hr'), createHandler);
departmentsRouter.patch('/:id', requireRole('admin', 'manager', 'hr'), updateHandler);
departmentsRouter.delete('/:id', requireRole('admin'), deleteHandler);
