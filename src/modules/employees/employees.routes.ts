import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  getHandler,
  listHandler,
  updateHandler,
} from './employees.controller';

export const employeesRouter = Router();

employeesRouter.use(requireAuth);

employeesRouter.get('/', listHandler);
employeesRouter.get('/:id', getHandler);
employeesRouter.post('/', requirePermission('people.manage'), createHandler);
employeesRouter.patch('/:id', requirePermission('people.manage'), updateHandler);
employeesRouter.delete('/:id', requireRole('admin'), deleteHandler);
