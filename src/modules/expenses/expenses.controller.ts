import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { EXPENSE_CATEGORIES } from '../../models/Expense';
import { objectId, parse, readPage } from '../../utils/validate';
import * as expensesService from './expenses.service';

const writeSchema = z.object({
  date: z.coerce.date(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.number().min(0),
  description: z.string().min(2).max(300),
  department: objectId.nullable().optional(),
  supplier: objectId.nullable().optional(),
});

const patchSchema = writeSchema.partial();

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  department: objectId.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const summarySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(
      await expensesService.listExpenses({
        ...readPage(query),
        category: query.category ?? null,
        department: query.department ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
      }),
    );
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    res.status(201).json(await expensesService.createExpense(body, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await expensesService.updateExpense(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await expensesService.deleteExpense(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function summaryHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(summarySchema, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * 86_400_000);
    res.json(await expensesService.expenseSummary(from, to));
  } catch (error) {
    next(error);
  }
}
