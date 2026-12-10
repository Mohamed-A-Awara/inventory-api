import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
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
departmentsRouter.post('/', requirePermission('people.manage'), createHandler);
departmentsRouter.patch('/:id', requirePermission('people.manage'), updateHandler);
departmentsRouter.delete('/:id', requireRole('admin'), deleteHandler);
