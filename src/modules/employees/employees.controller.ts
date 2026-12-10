import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { EMPLOYEE_STATUSES } from '../../models/Employee';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as employeesService from './employees.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
  department: objectId.optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
});

const writeSchema = z.object({
  code: z.string().min(2).max(20).optional(),
  name: z.string().min(2).max(120),
  nameAr: z.string().max(120).optional(),
  jobTitle: z.string().min(2).max(80),
  department: objectId,
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  hireDate: z.coerce.date(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
  user: objectId.nullable().optional(),
  notes: z.string().max(500).optional(),
});

const patchSchema = writeSchema.partial();

export async function listHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await employeesService.listEmployees({
      ...readPage(query),
      search: searchTerm(query.search),
      department: query.department ?? null,
      status: query.status ?? null,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    res.json(await employeesService.getEmployee(id));
  } catch (error) {
    next(error);
  }
}

export async function createHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = parse(writeSchema, req.body);
    res.status(201).json(await employeesService.createEmployee(body));
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(patchSchema, req.body);
    res.json(await employeesService.updateEmployee(id, body));
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    await employeesService.deleteEmployee(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
