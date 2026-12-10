import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as custodyService from './custody.service';

const issueSchema = z.object({
  employee: objectId,
  product: objectId,
  warehouse: objectId,
  quantity: z.number().int().positive(),
  note: z.string().max(300).optional(),
});

const returnSchema = z.object({
  quantity: z.number().int().positive(),
  reason: z.string().max(300).optional(),
});

const lossSchema = z.object({
  quantity: z.number().int().positive(),
  reason: z.string().min(3).max(300),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  employee: objectId.optional(),
  product: objectId.optional(),
  warehouse: objectId.optional(),
  status: z.enum(['open', 'closed']).optional(),
  search: z.string().optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await custodyService.listCustody({
        ...readPage(query),
        employee: query.employee ?? null,
        product: query.product ?? null,
        warehouse: query.warehouse ?? null,
        status: query.status ?? null,
        search: searchTerm(query.search),
      }),
    );
  } catch (error) {
    next(error);
  }
}

export async function issueHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(issueSchema, req.body);
    res.status(201).json(await custodyService.issueCustody(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function returnHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(returnSchema, req.body);
    res.json(await custodyService.returnCustody(id, body.quantity, body.reason, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function lossHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(lossSchema, req.body);
    res.json(await custodyService.writeOffCustody(id, body.quantity, body.reason, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function balancesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(z.object({ employee: objectId.optional() }), req.query);
    res.json({ items: await custodyService.custodyBalances(query.employee ?? null) });
  } catch (error) {
    next(error);
  }
}

export async function historyHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await custodyService.custodyHistory(id));
  } catch (error) {
    next(error);
  }
}
