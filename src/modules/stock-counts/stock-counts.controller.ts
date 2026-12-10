import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { STOCK_COUNT_STATUSES } from '../../models/StockCount';
import { objectId, parse, readPage } from '../../utils/validate';
import * as stockCountsService from './stock-counts.service';

const createSchema = z.object({
  warehouse: objectId,
  note: z.string().max(300).optional(),
  products: z.array(objectId).optional(),
});

const linesSchema = z.object({
  lines: z
    .array(z.object({ product: objectId, countedQuantity: z.number().int().min(0) }))
    .min(1),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  warehouse: objectId.optional(),
  status: z.enum(STOCK_COUNT_STATUSES).optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await stockCountsService.listStockCounts({
        ...readPage(query),
        warehouse: query.warehouse ?? null,
        status: query.status ?? null,
      }),
    );
  } catch (error) {
    next(error);
  }
}

export async function getHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await stockCountsService.getStockCount(id));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    res.status(201).json(await stockCountsService.createStockCount(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function linesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(linesSchema, req.body);
    res.json(await stockCountsService.recordCountedLines(id, body.lines));
  } catch (error) {
    next(error);
  }
}

export async function closeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await stockCountsService.closeStockCount(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function warehouseProductsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const warehouse = parse(objectId, req.params.warehouse);
    res.json({ items: await stockCountsService.warehouseProducts(warehouse) });
  } catch (error) {
    next(error);
  }
}
