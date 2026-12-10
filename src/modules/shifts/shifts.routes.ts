import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from './shifts.controller';

export const shiftsRouter = Router();

shiftsRouter.use(requireAuth);

shiftsRouter.get('/', listHandler);
shiftsRouter.post('/', requireRole('admin', 'manager', 'hr'), createHandler);
shiftsRouter.patch('/:id', requireRole('admin', 'manager', 'hr'), updateHandler);
shiftsRouter.delete('/:id', requireRole('admin'), deleteHandler);
