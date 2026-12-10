import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  decideHandler,
  deleteHandler,
  listHandler,
} from './leaves.controller';

export const leavesRouter = Router();

leavesRouter.use(requireAuth);

leavesRouter.get('/', listHandler);
leavesRouter.post('/', requireRole('admin', 'manager', 'hr'), createHandler);
leavesRouter.patch('/:id', requireRole('admin', 'manager', 'hr'), decideHandler);
leavesRouter.delete('/:id', requireRole('admin', 'manager', 'hr'), deleteHandler);
