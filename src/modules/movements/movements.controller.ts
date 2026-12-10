import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { MOVEMENT_CAUSES, MOVEMENT_TYPES } from '../../models/StockMovement';
import { objectId, parse, readPage } from '../../utils/validate';
import { can } from '../../middleware/auth';
import * as movementsService from './movements.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  product: objectId.optional(),
  warehouse: objectId.optional(),
  type: z.enum(MOVEMENT_TYPES).optional(),
  cause: z.enum(MOVEMENT_CAUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const createSchema = z
  .object({
    type: z.enum(MOVEMENT_TYPES),
    product: objectId,
    warehouse: objectId,
    quantity: z.number().min(0),
    unitCost: z.number().min(0).optional(),
    unitPrice: z.number().min(0).optional(),
    cause: z.enum(MOVEMENT_CAUSES).optional(),
    reason: z.string().max(300).optional(),
    reference: z.string().max(120).optional(),
  })
  .refine((body) => body.quantity > 0, {
    message: 'quantity must be greater than zero',
    path: ['quantity'],
  })
  .refine((body) => body.type !== 'adjustment' || Boolean(body.reason), {
    message: 'an adjustment needs a reason',
    path: ['reason'],
  });

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await movementsService.listMovements({
      ...readPage(query),
      product: query.product ?? null,
      warehouse: query.warehouse ?? null,
      type: query.type ?? null,
      cause: query.cause ?? null,
      from: query.from ?? null,
      to: query.to ?? null,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    // A cashier records what leaves the shelf and what a delivery brings in;
    // recounting the stock is a manager's call, so that check lives here.
    if (body.type === 'adjustment' && !can(req.user, 'stock.adjust')) {
      res.status(403).json({ error: 'You do not have permission to adjust stock' });
      return;
    }
    // A hand-written line still says why it happened: a delivery is a purchase,
    // something leaving the shelf is a sale, a recount is a count.
    const cause =
      body.cause ??
      (body.type === 'in' ? 'purchase' : body.type === 'out' ? 'sale' : 'count');
    const movement = await movementsService.recordMovement({ ...body, cause }, req.user!.id);
    res.status(201).json(movement);
  } catch (error) {
    next(error);
  }
}
