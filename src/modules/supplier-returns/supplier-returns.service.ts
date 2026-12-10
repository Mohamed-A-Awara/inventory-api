import {
  SupplierReturnModel,
  type SupplierReturnDocument,
  type SupplierReturnStatus,
} from '../../models/SupplierReturn';
import { SupplierModel } from '../../models/Supplier';
import { WarehouseModel } from '../../models/Warehouse';
import { ProductModel } from '../../models/Product';
import { ApiError } from '../../middleware/error';
import { recordMovement } from '../movements/movements.service';
import { escapeRegex, type Page } from '../../utils/validate';

interface Named {
  _id?: unknown;
  name?: string;
  code?: string;
  sku?: string;
}

function ref(value: unknown): { id: string; name: string; code: string } | null {
  if (!value || typeof value !== 'object') return null;
  const named = value as Named;
  return { id: String(named._id ?? ''), name: String(named.name ?? ''), code: named.code ?? '' };
}

function toView(row: SupplierReturnDocument) {
  return {
    id: row.id as string,
    code: row.code,
    supplier: ref(row.supplier),
    warehouse: ref(row.warehouse),
    status: row.status,
    lines: row.lines.map((line) => {
      const product = line.product as unknown as Named | null;
      return {
        product: {
          id: String(product?._id ?? line.product),
          name: String(product?.name ?? ''),
          sku: product?.sku ?? '',
        },
        quantity: line.quantity,
        unitCost: line.unitCost,
        lineTotal: line.quantity * line.unitCost,
      };
    }),
    total: row.total,
    reason: row.reason,
    createdBy: ref(row.createdBy),
    completedBy: ref(row.completedBy),
    completedAt: row.completedAt ?? null,
    createdAt: row.createdAt,
  };
}

const POPULATE = [
  { path: 'supplier', select: 'name' },
  { path: 'warehouse', select: 'name code' },
  { path: 'lines.product', select: 'name sku' },
  { path: 'createdBy', select: 'name' },
  { path: 'completedBy', select: 'name' },
];

async function load(id: string) {
  const row = await SupplierReturnModel.findById(id).populate(POPULATE);
  if (!row) throw new ApiError(404, 'Supplier return not found');
  return row;
}

async function nextCode(): Promise<string> {
  const last = await SupplierReturnModel.findOne({ code: /^SR-\d+$/ })
    .sort({ code: -1 })
    .select('code');
  const current = last ? Number(String(last.code).replace('SR-', '')) : 0;
  return `SR-${String(current + 1).padStart(4, '0')}`;
}

export interface SupplierReturnInput {
  supplier: string;
  warehouse: string;
  reason: string;
  lines: { product: string; quantity: number; unitCost?: number }[];
}

export async function createSupplierReturn(input: SupplierReturnInput, userId: string) {
  const [supplier, warehouse] = await Promise.all([
    SupplierModel.findById(input.supplier),
    WarehouseModel.findById(input.warehouse),
  ]);
  if (!supplier) throw new ApiError(422, 'supplier: no supplier with that id');
  if (!warehouse) throw new ApiError(422, 'warehouse: no warehouse with that id');

  const lines = [];
  for (const line of input.lines) {
    const product = await ProductModel.findById(line.product);
    if (!product) throw new ApiError(422, 'lines: no product with that id');
    const unitCost = line.unitCost ?? product.costPrice;
    lines.push({ product: product._id, quantity: line.quantity, unitCost });
  }

  const row = await SupplierReturnModel.create({
    code: await nextCode(),
    supplier: supplier._id,
    warehouse: warehouse._id,
    reason: input.reason,
    lines,
    total: lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0),
    createdBy: userId,
  });
  return toView(await load(String(row._id)));
}

/** Completing it takes the units out of stock: they are going back to the supplier. */
export async function completeSupplierReturn(id: string, userId: string) {
  const row = await SupplierReturnModel.findById(id);
  if (!row) throw new ApiError(404, 'Supplier return not found');
  if (row.status !== 'draft') throw new ApiError(409, `This return is already ${row.status}`);

  const written: { product: string; quantity: number }[] = [];
  try {
    for (const line of row.lines) {
      await recordMovement(
        {
          type: 'out',
          cause: 'supplier_return',
          product: String(line.product),
          warehouse: String(row.warehouse),
          quantity: line.quantity,
          unitCost: line.unitCost,
          reason: `Return ${row.code} to supplier`,
          reference: row.code,
        },
        userId,
      );
      written.push({ product: String(line.product), quantity: line.quantity });
    }
  } catch (error) {
    for (const line of written) {
      await recordMovement(
        {
          type: 'in',
          cause: 'supplier_return',
          product: line.product,
          warehouse: String(row.warehouse),
          quantity: line.quantity,
          reason: `Return ${row.code} could not be completed`,
          reference: row.code,
        },
        userId,
      );
    }
    throw error;
  }

  row.status = 'completed';
  row.completedBy = userId as unknown as typeof row.completedBy;
  row.completedAt = new Date();
  await row.save();
  return toView(await load(id));
}

export async function cancelSupplierReturn(id: string) {
  const row = await SupplierReturnModel.findById(id);
  if (!row) throw new ApiError(404, 'Supplier return not found');
  if (row.status === 'completed') {
    throw new ApiError(409, 'This return was already completed');
  }
  row.status = 'cancelled';
  await row.save();
  return toView(await load(id));
}

export interface ListSupplierReturnsQuery extends Page {
  supplier: string | null;
  warehouse: string | null;
  status: SupplierReturnStatus | null;
  search: string | null;
}

export async function listSupplierReturns(query: ListSupplierReturnsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.supplier) filter.supplier = query.supplier;
  if (query.warehouse) filter.warehouse = query.warehouse;
  if (query.status) filter.status = query.status;
  if (query.search) filter.code = new RegExp(escapeRegex(query.search), 'i');

  const [items, total] = await Promise.all([
    SupplierReturnModel.find(filter)
      .populate(POPULATE)
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    SupplierReturnModel.countDocuments(filter),
  ]);
  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function getSupplierReturn(id: string) {
  return toView(await load(id));
}
