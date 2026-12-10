import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { SUPPLIER_RETURN_STATUSES } from '../../models/SupplierReturn';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as supplierReturnsService from './supplier-returns.service';

const createSchema = z.object({
  supplier: objectId,
  warehouse: objectId,
  reason: z.string().min(3).max(300),
  lines: z
    .array(
      z.object({
        product: objectId,
        quantity: z.number().int().positive(),
        unitCost: z.number().min(0).optional(),
      }),
    )
    .min(1),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  supplier: objectId.optional(),
  warehouse: objectId.optional(),
  status: z.enum(SUPPLIER_RETURN_STATUSES).optional(),
  search: z.string().optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await supplierReturnsService.listSupplierReturns({
        ...readPage(query),
        supplier: query.supplier ?? null,
        warehouse: query.warehouse ?? null,
        status: query.status ?? null,
        search: searchTerm(query.search),
      }),
    );
  } catch (error) {
    next(error);
  }
}

export async function getHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await supplierReturnsService.getSupplierReturn(id));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    res.status(201).json(await supplierReturnsService.createSupplierReturn(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function completeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await supplierReturnsService.completeSupplierReturn(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function cancelHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await supplierReturnsService.cancelSupplierReturn(id));
  } catch (error) {
    next(error);
  }
}
