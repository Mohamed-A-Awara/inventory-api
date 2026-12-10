import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { parse } from '../../utils/validate';
import * as reportsService from './reports.service';

function range(query: { from?: Date; to?: Date }): { from: Date; to: Date } {
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
  return { from, to };
}

const groupSchema = z.object({
  groupBy: z.enum(['category', 'warehouse']).optional(),
});

const rangeSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function overviewHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await reportsService.overview());
  } catch (error) {
    next(error);
  }
}

export async function stockValueHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(groupSchema, req.query);
    res.json({ groupBy: query.groupBy ?? 'category', rows: await reportsService.stockValue(query.groupBy ?? 'category') });
  } catch (error) {
    next(error);
  }
}

export async function movementsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(rangeSchema, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
    res.json({ from, to, rows: await reportsService.movementSeries(from, to) });
  } catch (error) {
    next(error);
  }
}

export async function lowStockHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ items: await reportsService.lowStock() });
  } catch (error) {
    next(error);
  }
}

export async function marginHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(rangeSchema, req.query);
    const { from, to } = range(query);
    res.json(await reportsService.marginReport(from, to));
  } catch (error) {
    next(error);
  }
}

export async function purchasesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(rangeSchema, req.query);
    const { from, to } = range(query);
    res.json(await reportsService.purchasesReport(from, to));
  } catch (error) {
    next(error);
  }
}

export async function profitHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(rangeSchema, req.query);
    const { from, to } = range(query);
    res.json(await reportsService.profitReport(from, to));
  } catch (error) {
    next(error);
  }
}

export async function departmentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = parse(rangeSchema, req.query);
    const { from, to } = range(query);
    res.json({ from, to, rows: await reportsService.departmentReport(from, to) });
  } catch (error) {
    next(error);
  }
}
