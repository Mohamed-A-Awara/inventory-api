import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { PO_STATUSES } from '../../models/PurchaseOrder';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as purchaseOrdersService from './purchase-orders.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  status: z.enum(PO_STATUSES).optional(),
  supplier: objectId.optional(),
  search: z.string().optional(),
});

const createSchema = z.object({
  supplier: objectId,
  warehouse: objectId,
  lines: z
    .array(
      z.object({
        product: objectId,
        quantity: z.number().int().min(1),
        unitCost: z.number().min(0),
      }),
    )
    .min(1),
  notes: z.string().max(500).optional(),
  status: z.enum(['draft', 'ordered']).optional(),
});

const statusSchema = z.object({
  status: z.enum(['ordered', 'cancelled']),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await purchaseOrdersService.listPurchaseOrders({
      ...readPage(query),
      status: query.status ?? null,
      supplier: query.supplier ?? null,
      search: searchTerm(query.search),
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await purchaseOrdersService.getPurchaseOrder(id));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    const order = await purchaseOrdersService.createPurchaseOrder(body, req.user!.id);
    res.status(201).json(order);
  } catch (error) {
    next(error);
  }
}

export async function statusHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(statusSchema, req.body);
    res.json(await purchaseOrdersService.setStatus(id, body.status));
  } catch (error) {
    next(error);
  }
}

export async function receiveHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await purchaseOrdersService.receivePurchaseOrder(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}
