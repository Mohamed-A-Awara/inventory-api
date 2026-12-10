import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth';
import {
  checkInHandler,
  checkOutHandler,
  listHandler,
  markHandler,
  meCheckInHandler,
  meCheckOutHandler,
  meHandler,
  summaryHandler,
} from './attendance.controller';

export const attendanceRouter = Router();

attendanceRouter.use(requireAuth);

// Self-service: anyone with a linked employee record can clock themselves.
attendanceRouter.get('/me', meHandler);
attendanceRouter.post('/me/check-in', meCheckInHandler);
attendanceRouter.post('/me/check-out', meCheckOutHandler);

attendanceRouter.get('/', listHandler);
attendanceRouter.get('/summary', summaryHandler);
attendanceRouter.post('/check-in', requirePermission('people.manage'), checkInHandler);
attendanceRouter.post('/check-out', requirePermission('people.manage'), checkOutHandler);
attendanceRouter.post('/mark', requirePermission('people.manage'), markHandler);
