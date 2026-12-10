import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  checkInHandler,
  checkOutHandler,
  listHandler,
  markHandler,
  summaryHandler,
} from './attendance.controller';

export const attendanceRouter = Router();

attendanceRouter.use(requireAuth);

attendanceRouter.get('/', listHandler);
attendanceRouter.get('/summary', summaryHandler);
attendanceRouter.post('/check-in', requireRole('admin', 'manager', 'hr'), checkInHandler);
attendanceRouter.post('/check-out', requireRole('admin', 'manager', 'hr'), checkOutHandler);
attendanceRouter.post('/mark', requireRole('admin', 'manager', 'hr'), markHandler);
