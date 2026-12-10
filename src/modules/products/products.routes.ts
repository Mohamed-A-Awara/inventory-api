import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  barcodeHandler,
  createHandler,
  deleteHandler,
  getHandler,
  listHandler,
  updateHandler,
} from './products.controller';

export const productsRouter = Router();

productsRouter.use(requireAuth);

// Cashiers need to look products up; only managers and admins change them.
productsRouter.get('/', listHandler);
// Before '/:id', so "barcode" is never read as an id.
productsRouter.get('/barcode/:code', barcodeHandler);
productsRouter.get('/:id', getHandler);
productsRouter.post('/', requireRole('admin', 'manager'), createHandler);
productsRouter.patch('/:id', requireRole('admin', 'manager'), updateHandler);
productsRouter.delete('/:id', requireRole('admin'), deleteHandler);
