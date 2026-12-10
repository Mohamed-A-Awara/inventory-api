import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFound } from './middleware/error';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { categoriesRouter } from './modules/categories/categories.routes';
import { suppliersRouter } from './modules/suppliers/suppliers.routes';
import { warehousesRouter } from './modules/warehouses/warehouses.routes';
import { productsRouter } from './modules/products/products.routes';
import { stockRouter } from './modules/stock/stock.routes';
import { movementsRouter } from './modules/movements/movements.routes';
import { purchaseOrdersRouter } from './modules/purchase-orders/purchase-orders.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { departmentsRouter } from './modules/departments/departments.routes';
import { employeesRouter } from './modules/employees/employees.routes';
import { shiftsRouter } from './modules/shifts/shifts.routes';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { leavesRouter } from './modules/leaves/leaves.routes';
import { custodyRouter } from './modules/custody/custody.routes';
import { transfersRouter } from './modules/transfers/transfers.routes';
import { stockCountsRouter } from './modules/stock-counts/stock-counts.routes';
import { supplierReturnsRouter } from './modules/supplier-returns/supplier-returns.routes';
import { writeOffsRouter } from './modules/write-offs/write-offs.routes';
import { expensesRouter } from './modules/expenses/expenses.routes';

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.length > 0 ? env.corsOrigin : true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/suppliers', suppliersRouter);
  app.use('/api/warehouses', warehousesRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/stock', stockRouter);
  app.use('/api/movements', movementsRouter);
  app.use('/api/purchase-orders', purchaseOrdersRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/employees', employeesRouter);
  app.use('/api/shifts', shiftsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/leaves', leavesRouter);
  app.use('/api/custody', custodyRouter);
  app.use('/api/transfers', transfersRouter);
  app.use('/api/stock-counts', stockCountsRouter);
  app.use('/api/supplier-returns', supplierReturnsRouter);
  app.use('/api/write-offs', writeOffsRouter);
  app.use('/api/expenses', expensesRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
