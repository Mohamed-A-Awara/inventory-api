import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { createHandler, listHandler, summaryHandler } from './write-offs.controller';

export const writeOffsRouter = Router();

writeOffsRouter.use(requireAuth);

writeOffsRouter.get('/', listHandler);
writeOffsRouter.get('/summary', summaryHandler);
writeOffsRouter.post('/', requirePermission('stock.writeoff'), createHandler);
