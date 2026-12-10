import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import {
  departmentsHandler,
  lowStockHandler,
  marginHandler,
  movementsHandler,
  overviewHandler,
  profitHandler,
  purchasesHandler,
  stockValueHandler,
} from './reports.controller';

export const reportsRouter = Router();

reportsRouter.use(requireAuth);

// Everyone can see the dashboard and the low-stock list, because a cashier
// needs to know what is running out. Money reports are for managers.
reportsRouter.get('/overview', overviewHandler);
reportsRouter.get('/low-stock', lowStockHandler);
reportsRouter.get('/stock-value', requirePermission('finance.reports'), stockValueHandler);
reportsRouter.get('/movements', requirePermission('finance.reports'), movementsHandler);
reportsRouter.get('/margin', requirePermission('finance.reports'), marginHandler);
reportsRouter.get('/purchases', requirePermission('finance.reports'), purchasesHandler);
reportsRouter.get('/profit', requirePermission('finance.reports'), profitHandler);
reportsRouter.get('/departments', requirePermission('finance.reports'), departmentsHandler);
