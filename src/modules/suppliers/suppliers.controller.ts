import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as suppliersService from './suppliers.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
  active: z.enum(['true', 'false']).optional(),
});

const writeSchema = z.object({
  name: z.string().min(2).max(120),
  contactName: z.string().max(80).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
  active: z.boolean().optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await suppliersService.listSuppliers({
      ...readPage(query),
      search: searchTerm(query.search),
      active: query.active === undefined ? null : query.active === 'true',
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    const supplier = await suppliersService.createSupplier(body);
    res.status(201).json(supplier);
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    const supplier = await suppliersService.updateSupplier(id, body);
    res.json(supplier);
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await suppliersService.deleteSupplier(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
