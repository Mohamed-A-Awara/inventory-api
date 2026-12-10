import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { UNITS } from '../../models/Product';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as productsService from './products.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
  category: objectId.optional(),
  supplier: objectId.optional(),
  active: z.enum(['true', 'false']).optional(),
});

const writeSchema = z.object({
  sku: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  nameAr: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  category: objectId,
  supplier: objectId.nullable().optional(),
  unit: z.enum(UNITS).optional(),
  costPrice: z.number().min(0),
  salePrice: z.number().min(0),
  reorderLevel: z.number().min(0).optional(),
  barcode: z.string().max(60).optional(),
  active: z.boolean().optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await productsService.listProducts({
      ...readPage(query),
      search: searchTerm(query.search),
      category: query.category ?? null,
      supplier: query.supplier ?? null,
      active: query.active === undefined ? null : query.active === 'true',
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await productsService.getProduct(id));
  } catch (error) {
    next(error);
  }
}

export async function barcodeHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const code = String(req.params.code ?? '').trim();
    if (code.length === 0) throw new Error('barcode is required');
    res.json(await productsService.getProductByBarcode(code));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    res.status(201).json(await productsService.createProduct(body));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await productsService.updateProduct(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await productsService.deleteProduct(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
