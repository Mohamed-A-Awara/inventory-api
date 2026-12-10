import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as stockService from './stock.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  warehouse: objectId.optional(),
  search: z.string().optional(),
  low: z.enum(['true', 'false']).optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await stockService.listStock({
      ...readPage(query),
      warehouse: query.warehouse ?? null,
      search: searchTerm(query.search),
      lowOnly: query.low === 'true',
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}
