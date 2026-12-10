import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as departmentsService from './departments.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
  active: z.enum(['true', 'false']).optional(),
});

const writeSchema = z.object({
  name: z.string().min(2).max(80),
  nameAr: z.string().max(80).optional(),
  description: z.string().max(400).optional(),
  manager: objectId.nullable().optional(),
  active: z.boolean().optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await departmentsService.listDepartments({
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
    res.status(201).json(await departmentsService.createDepartment(body));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await departmentsService.updateDepartment(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await departmentsService.deleteDepartment(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
