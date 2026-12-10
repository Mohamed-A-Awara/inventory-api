import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { createHandler, listHandler } from './movements.controller';

export const movementsRouter = Router();

movementsRouter.use(requireAuth);

// The ledger is append-only: there is no update and no delete.
movementsRouter.get('/', listHandler);
movementsRouter.post('/', createHandler);
