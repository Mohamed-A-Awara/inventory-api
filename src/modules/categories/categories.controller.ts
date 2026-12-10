import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as categoriesService from './categories.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
});

const writeSchema = z.object({
  name: z.string().min(2).max(80),
  nameAr: z.string().max(80).optional(),
  description: z.string().max(400).optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await categoriesService.listCategories({
      ...readPage(query),
      search: searchTerm(query.search),
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    res.status(201).json(await categoriesService.createCategory(body));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await categoriesService.updateCategory(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await categoriesService.deleteCategory(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
