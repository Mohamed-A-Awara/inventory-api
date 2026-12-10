import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  summaryHandler,
  updateHandler,
} from './expenses.controller';

export const expensesRouter = Router();

expensesRouter.use(requireAuth);

expensesRouter.get('/', requirePermission('finance.expenses'), listHandler);
expensesRouter.get('/summary', requirePermission('finance.expenses'), summaryHandler);
expensesRouter.post('/', requirePermission('finance.expenses'), createHandler);
expensesRouter.patch('/:id', requirePermission('finance.expenses'), updateHandler);
expensesRouter.delete('/:id', requireRole('admin'), deleteHandler);
