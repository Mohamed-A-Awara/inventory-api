import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  listHandler,
  resetPasswordHandler,
  updateHandler,
} from './users.controller';

export const usersRouter = Router();

// Only an admin manages accounts: managers run the stock, not the people.
usersRouter.use(requireAuth, requireRole('admin'));

usersRouter.get('/', listHandler);
usersRouter.post('/', createHandler);
usersRouter.patch('/:id', updateHandler);
usersRouter.post('/:id/password', resetPasswordHandler);
