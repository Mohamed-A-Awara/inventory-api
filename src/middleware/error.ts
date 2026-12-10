import type { NextFunction, Request, Response } from 'express';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  // A duplicate key means a unique field (sku, code, email) is already taken.
  if (err instanceof Error && err.name === 'MongoServerError') {
    const code = (err as Error & { code?: number }).code;
    if (code === 11000) {
      res.status(409).json({ error: 'That value is already taken' });
      return;
    }
  }

  if (err instanceof Error && err.name === 'ValidationError') {
    res.status(400).json({ error: err.message });
    return;
  }

  if (err instanceof Error && err.name === 'CastError') {
    res.status(400).json({ error: 'That id is not valid' });
    return;
  }

  // eslint-disable-next-line no-console
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}
