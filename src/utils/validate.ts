import { z } from 'zod';
import { ApiError } from '../middleware/error';

/** Parse a request body with zod, turning the first issue into a 422. */
export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first?.path.join('.');
    throw new ApiError(
      422,
      first ? (path ? `${path}: ${first.message}` : first.message) : 'Invalid request body',
    );
  }
  return result.data as z.infer<T>;
}

export const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'must be a 24 character id');

export interface Page {
  page: number;
  limit: number;
  skip: number;
}

/** `?page=2&limit=25`, clamped so one request can never scan the collection. */
export function readPage(query: Record<string, unknown>): Page {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const rawLimit = Number(query.limit ?? 20) || 20;
  const limit = Math.min(100, Math.max(1, rawLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function searchTerm(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Escape a user string before it goes into a regular expression. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
