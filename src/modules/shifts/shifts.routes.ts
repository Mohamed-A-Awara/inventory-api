import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './shifts.controller';

export const shiftsRouter = Router();

shiftsRouter.use(requireAuth);

shiftsRouter.get('/', listHandler);
shiftsRouter.post('/', requirePermission('people.manage'), createHandler);
shiftsRouter.patch('/:id', requirePermission('people.manage'), updateHandler);
shiftsRouter.delete('/:id', requireRole('admin'), deleteHandler);
