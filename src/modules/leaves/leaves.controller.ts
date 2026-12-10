import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { LEAVE_STATUSES, LEAVE_TYPES } from '../../models/LeaveRequest';
import { objectId, parse, readPage } from '../../utils/validate';
import { isDayKey } from '../../utils/dates';
import * as leavesService from './leaves.service';

const day = z.string().refine(isDayKey, 'must be a real date as yyyy-mm-dd');

const createSchema = z.object({
  employee: objectId,
  type: z.enum(LEAVE_TYPES),
  from: day,
  to: day,
  reason: z.string().max(400).optional(),
});

const decisionSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  note: z.string().max(300).optional(),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  employee: objectId.optional(),
  department: objectId.optional(),
  status: z.enum(LEAVE_STATUSES).optional(),
  from: day.optional(),
  to: day.optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await leavesService.listLeaves({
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

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    res.status(201).json(await leavesService.createLeave(body));
  } catch (error) {
    next(error);
  }
}

export async function decideHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(decisionSchema, req.body);
    res.json(await leavesService.decideLeave(id, body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await leavesService.cancelLeave(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

const myRequestSchema = z.object({
  type: z.enum(LEAVE_TYPES),
  from: day,
  to: day,
  reason: z.string().max(400).optional(),
});

export async function meHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await leavesService.myLeaves(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function meRequestHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(myRequestSchema, req.body);
    res.status(201).json(await leavesService.requestMyLeave(req.user!.id, body));
  } catch (error) {
    next(error);
  }
}
