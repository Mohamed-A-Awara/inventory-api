import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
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
employeesRouter.post('/', requireRole('admin', 'manager', 'hr'), createHandler);
employeesRouter.patch('/:id', requireRole('admin', 'manager', 'hr'), updateHandler);
employeesRouter.delete('/:id', requireRole('admin'), deleteHandler);
