import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  lowStockHandler,
  movementsHandler,
  overviewHandler,
  stockValueHandler,
} from './reports.controller';

export const reportsRouter = Router();

reportsRouter.use(requireAuth);

// Everyone can see the dashboard and the low-stock list, because a cashier
// needs to know what is running out. Money reports are for managers.
reportsRouter.get('/overview', overviewHandler);
reportsRouter.get('/low-stock', lowStockHandler);
reportsRouter.get('/stock-value', requireRole('admin', 'manager'), stockValueHandler);
reportsRouter.get('/movements', requireRole('admin', 'manager'), movementsHandler);
