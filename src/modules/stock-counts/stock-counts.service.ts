import { StockCountModel, type StockCountDocument } from '../../models/StockCount';
import { StockLevelModel } from '../../models/StockLevel';
import { WarehouseModel } from '../../models/Warehouse';
import { ProductModel } from '../../models/Product';
import { ApiError } from '../../middleware/error';
import { recordMovement } from '../movements/movements.service';
import type { Page } from '../../utils/validate';

interface Named {
  _id?: unknown;
  name?: string;
  code?: string;
  sku?: string;
  costPrice?: number;
}

function ref(value: unknown): { id: string; name: string; code: string } | null {
  if (!value || typeof value !== 'object') return null;
  const named = value as Named;
  return { id: String(named._id ?? ''), name: String(named.name ?? ''), code: named.code ?? '' };
}

function toView(count: StockCountDocument) {
  const lines = count.lines.map((line) => {
    const product = line.product as unknown as Named | null;
    const counted = line.countedQuantity ?? null;
    const difference = counted === null ? null : counted - line.expectedQuantity;
    return {
      product: {
        id: String(product?._id ?? line.product),
        name: String(product?.name ?? ''),
        sku: product?.sku ?? '',
        costPrice: product?.costPrice ?? 0,
      },
      expectedQuantity: line.expectedQuantity,
      countedQuantity: counted,
      difference,
    };
  });

  const counted = lines.filter((line) => line.countedQuantity !== null);
  return {
    id: count.id as string,
    code: count.code,
    warehouse: ref(count.warehouse),
    status: count.status,
    lines,
    linesCount: lines.length,
    countedLines: counted.length,
    surplus: counted.filter((line) => (line.difference ?? 0) > 0).length,
    shortage: counted.filter((line) => (line.difference ?? 0) < 0).length,
    note: count.note ?? '',
    createdBy: ref(count.createdBy),
    closedBy: ref(count.closedBy),
    closedAt: count.closedAt ?? null,
    createdAt: count.createdAt,
  };
}

const POPULATE = [
  { path: 'warehouse', select: 'name code' },
  { path: 'lines.product', select: 'name sku costPrice' },
  { path: 'createdBy', select: 'name' },
  { path: 'closedBy', select: 'name' },
];

async function load(id: string) {
  const count = await StockCountModel.findById(id).populate(POPULATE);
  if (!count) throw new ApiError(404, 'Stock count not found');
  return count;
}

async function nextCode(): Promise<string> {
  const last = await StockCountModel.findOne({ code: /^SC-\d+$/ }).sort({ code: -1 }).select('code');
  const current = last ? Number(String(last.code).replace('SC-', '')) : 0;
  return `SC-${String(current + 1).padStart(4, '0')}`;
}

export interface StockCountInput {
  warehouse: string;
  note?: string;
  /** Optional: count only these products. Default: everything with a level here. */
  products?: string[];
}

export async function createStockCount(input: StockCountInput, userId: string) {
  const warehouse = await WarehouseModel.findById(input.warehouse);
  if (!warehouse) throw new ApiError(422, 'warehouse: no warehouse with that id');

  let products = input.products ?? [];
  if (products.length === 0) {
    const levels = await StockLevelModel.find({ warehouse: warehouse._id }).select('product');
    products = levels.map((level) => String(level.product));
  }
  if (products.length === 0) {
    throw new ApiError(409, 'This warehouse has no stock to count yet');
  }

  const levels = await StockLevelModel.find({
    warehouse: warehouse._id,
    product: { $in: products },
  });
  const expected = new Map(levels.map((level) => [String(level.product), level.quantity]));

  const count = await StockCountModel.create({
    code: await nextCode(),
    warehouse: warehouse._id,
    lines: products.map((product) => ({
      product,
      expectedQuantity: expected.get(product) ?? 0,
    })),
    note: input.note,
    createdBy: userId,
  });
  return toView(await load(String(count._id)));
}

export interface CountedLine {
  product: string;
  countedQuantity: number;
}

/** Fills in what was actually counted. Only a draft count can be edited. */
export async function recordCountedLines(id: string, lines: CountedLine[]) {
  const count = await StockCountModel.findById(id);
  if (!count) throw new ApiError(404, 'Stock count not found');
  if (count.status === 'closed') {
    throw new ApiError(409, 'This count is closed. Start a new one to count again.');
  }

  for (const line of lines) {
    const target = count.lines.find((row) => String(row.product) === line.product);
    if (!target) {
      throw new ApiError(422, `product ${line.product} is not part of this count`);
    }
    target.countedQuantity = line.countedQuantity;
    target.difference = line.countedQuantity - target.expectedQuantity;
  }
  await count.save();
  return toView(await load(id));
}

/**
 * Closing the count writes one adjustment per line that does not match, so the
 * system ends up agreeing with what is actually on the shelf. Lines nobody
 * counted are left alone: an uncounted product is not a zero.
 */
export async function closeStockCount(id: string, userId: string) {
  const count = await StockCountModel.findById(id);
  if (!count) throw new ApiError(404, 'Stock count not found');
  if (count.status === 'closed') throw new ApiError(409, 'This count is already closed');

  const counted = count.lines.filter((line) => line.countedQuantity !== null);
  if (counted.length === 0) {
    throw new ApiError(409, 'Enter at least one counted quantity before closing the count');
  }

  for (const line of counted) {
    if (line.countedQuantity === line.expectedQuantity) continue;
    await recordMovement(
      {
        type: 'adjustment',
        cause: 'count',
        product: String(line.product),
        warehouse: String(count.warehouse),
        quantity: line.countedQuantity ?? 0,
        reason: `Stock count ${count.code}`,
        reference: count.code,
      },
      userId,
    );
  }

  count.status = 'closed';
  count.closedBy = userId as unknown as typeof count.closedBy;
  count.closedAt = new Date();
  await count.save();
  return toView(await load(id));
}

export interface ListStockCountsQuery extends Page {
  warehouse: string | null;
  status: 'draft' | 'closed' | null;
}

export async function listStockCounts(query: ListStockCountsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.warehouse) filter.warehouse = query.warehouse;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    StockCountModel.find(filter)
      .populate(POPULATE)
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    StockCountModel.countDocuments(filter),
  ]);
  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function getStockCount(id: string) {
  return toView(await load(id));
}

/** Products in a warehouse, so the screen can offer a pick list. */
export async function warehouseProducts(warehouse: string) {
  const levels = await StockLevelModel.find({ warehouse })
    .populate('product', 'name sku costPrice')
    .sort({ quantity: -1 });
  return levels.map((level) => ({
    product: {
      id: String((level.product as unknown as Named)?._id ?? level.product),
      name: String((level.product as unknown as Named)?.name ?? ''),
      sku: (level.product as unknown as Named)?.sku ?? '',
    },
    quantity: level.quantity,
  }));
}

export async function productExists(id: string): Promise<boolean> {
  return Boolean(await ProductModel.exists({ _id: id }));
}
