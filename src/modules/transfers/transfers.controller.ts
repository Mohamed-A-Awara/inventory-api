import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { TRANSFER_STATUSES } from '../../models/Transfer';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as transfersService from './transfers.service';

const lineSchema = z.object({
  product: objectId,
  quantity: z.number().int().positive(),
});

const createSchema = z.object({
  from: objectId,
  to: objectId,
  lines: z.array(lineSchema).min(1),
  note: z.string().max(300).optional(),
});

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  status: z.enum(TRANSFER_STATUSES).optional(),
  from: objectId.optional(),
  to: objectId.optional(),
  search: z.string().optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await transfersService.listTransfers({
        ...readPage(query),
        status: query.status ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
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
    res.json(await transfersService.getTransfer(id));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    res.status(201).json(await transfersService.createTransfer(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function sendHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await transfersService.sendTransfer(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function receiveHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await transfersService.receiveTransfer(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function cancelHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await transfersService.cancelTransfer(id, req.user!.id));
  } catch (error) {
    next(error);
  }
}
