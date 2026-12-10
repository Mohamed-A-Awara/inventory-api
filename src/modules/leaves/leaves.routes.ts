import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  createHandler,
  decideHandler,
  deleteHandler,
  listHandler,
  meHandler,
  meRequestHandler,
} from './leaves.controller';

export const leavesRouter = Router();

leavesRouter.use(requireAuth);

leavesRouter.get('/me', meHandler);
leavesRouter.post('/me', meRequestHandler);

leavesRouter.get('/', listHandler);
leavesRouter.post('/', requirePermission('people.manage'), createHandler);
leavesRouter.patch('/:id', requirePermission('people.manage'), decideHandler);
leavesRouter.delete('/:id', requirePermission('people.manage'), deleteHandler);
