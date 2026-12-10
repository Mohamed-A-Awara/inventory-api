import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ATTENDANCE_STATUSES } from '../../models/Attendance';
import { objectId, parse, readPage } from '../../utils/validate';
import { isDayKey } from '../../utils/dates';
import * as attendanceService from './attendance.service';

const day = z.string().refine(isDayKey, 'must be a real date as yyyy-mm-dd');

const checkInSchema = z.object({
  employee: objectId,
  shift: objectId.nullable().optional(),
  at: z.coerce.date().optional(),
});

const checkOutSchema = z.object({
  employee: objectId,
  at: z.coerce.date().optional(),
});

const markSchema = z.object({
  employee: objectId,
  day,
  status: z.enum(ATTENDANCE_STATUSES),
  note: z.string().max(300).optional(),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  employee: objectId.optional(),
  department: objectId.optional(),
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  from: day.optional(),
  to: day.optional(),
});

const summarySchema = z.object({
  from: day,
  to: day,
  department: objectId.optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await attendanceService.listAttendance({
        ...readPage(query),
        employee: query.employee ?? null,
        department: query.department ?? null,
        status: query.status ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
      }),
    );
  } catch (error) {
    next(error);
  }
}

export async function checkInHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(checkInSchema, req.body);
    res.status(201).json(await attendanceService.checkIn(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function checkOutHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(checkOutSchema, req.body);
    res.json(await attendanceService.checkOut(body.employee, body.at));
  } catch (error) {
    next(error);
  }
}

export async function markHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(markSchema, req.body);
    res.status(201).json(await attendanceService.markDay(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function summaryHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(summarySchema, req.query);
    const items = await attendanceService.attendanceSummary({
      from: query.from,
      to: query.to,
      department: query.department ?? null,
    });
    res.json({ items, from: query.from, to: query.to });
  } catch (error) {
    next(error);
  }
}

const myRangeSchema = z.object({
  from: day.optional(),
  to: day.optional(),
});

const myCheckInSchema = z.object({ shift: objectId.nullable().optional() });

export async function meHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(myRangeSchema, req.query);
    res.json(await attendanceService.myAttendance(req.user!.id, query.from ?? null, query.to ?? null));
  } catch (error) {
    next(error);
  }
}

export async function meCheckInHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(myCheckInSchema, req.body ?? {});
    res.status(201).json(await attendanceService.myCheckIn(req.user!.id, body.shift ?? null));
  } catch (error) {
    next(error);
  }
}

export async function meCheckOutHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await attendanceService.myCheckOut(req.user!.id));
  } catch (error) {
    next(error);
  }
}
