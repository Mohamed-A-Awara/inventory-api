import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage } from '../../utils/validate';
import * as shiftsService from './shifts.service';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM');

const writeSchema = z.object({
  name: z.string().min(2).max(60),
  startTime: time,
  endTime: time,
  graceMinutes: z.number().int().min(0).max(120).optional(),
  active: z.boolean().optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await shiftsService.listShifts(readPage(req.query as Record<string, unknown>)));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    res.status(201).json(await shiftsService.createShift(body));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await shiftsService.updateShift(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await shiftsService.deleteShift(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
