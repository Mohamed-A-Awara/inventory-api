import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ROLES } from '../../models/User';
import { PERMISSIONS } from '../../config/permissions';
import { objectId, parse, readPage, searchTerm } from '../../utils/validate';
import * as usersService from './users.service';

const listSchema = z.object({
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  search: z.string().optional(),
  role: z.enum(ROLES).optional(),
  active: z.enum(['true', 'false']).optional(),
});

const createSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  role: z.enum(ROLES),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

const updateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

const resetSchema = z.object({
  password: z.string().min(8).max(72),
});

export async function listHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const page = readPage(query);
    const result = await usersService.listUsers({
      ...page,
      search: searchTerm(query.search),
      role: query.role ?? null,
      active: query.active === undefined ? null : query.active === 'true',
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function createHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    const user = await usersService.createUser(body);
    res.status(201).json(user);
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(updateSchema, req.body);
    const user = await usersService.updateUser(id, body);
    res.json(user);
  } catch (error) {
    next(error);
  }
}

export async function resetPasswordHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parse(objectId, req.params.id);
    const body = parse(resetSchema, req.body);
    await usersService.resetPassword(id, body.password);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
