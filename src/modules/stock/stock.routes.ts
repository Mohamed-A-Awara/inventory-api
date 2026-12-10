import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { listHandler } from './stock.controller';

export const stockRouter = Router();

stockRouter.use(requireAuth);

stockRouter.get('/', listHandler);
