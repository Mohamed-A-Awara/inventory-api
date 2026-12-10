import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { WRITE_OFF_KINDS } from '../../models/WriteOff';
import { objectId, parse, readPage } from '../../utils/validate';
import * as writeOffsService from './write-offs.service';

const createSchema = z.object({
  warehouse: objectId,
  product: objectId,
  quantity: z.number().int().positive(),
  kind: z.enum(WRITE_OFF_KINDS),
  reason: z.string().min(3).max(300),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  warehouse: objectId.optional(),
  product: objectId.optional(),
  kind: z.enum(WRITE_OFF_KINDS).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const summarySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await writeOffsService.listWriteOffs({
        ...readPage(query),
        warehouse: query.warehouse ?? null,
        product: query.product ?? null,
        kind: query.kind ?? null,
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
    res.status(201).json(await writeOffsService.createWriteOff(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function summaryHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(summarySchema, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * 86_400_000);
    res.json(await writeOffsService.writeOffSummary(from, to));
  } catch (error) {
    next(error);
  }
}
