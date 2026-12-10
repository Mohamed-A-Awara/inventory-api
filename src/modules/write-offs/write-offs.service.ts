import { WriteOffModel, type WriteOffDocument, type WriteOffKind } from '../../models/WriteOff';
import { ProductModel } from '../../models/Product';
import { WarehouseModel } from '../../models/Warehouse';
import { ApiError } from '../../middleware/error';
import { recordMovement } from '../movements/movements.service';
import type { Page } from '../../utils/validate';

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

function toView(row: WriteOffDocument) {
  return {
    id: row.id as string,
    code: row.code,
    warehouse: ref(row.warehouse),
    product: {
      id: String((row.product as unknown as Named)?._id ?? row.product),
      name: String((row.product as unknown as Named)?.name ?? ''),
      sku: (row.product as unknown as Named)?.sku ?? '',
    },
    quantity: row.quantity,
    kind: row.kind,
    value: row.value,
    reason: row.reason,
    createdBy: ref(row.createdBy),
    createdAt: row.createdAt,
  };
}

async function nextCode(): Promise<string> {
  const last = await WriteOffModel.findOne({ code: /^WO-\d+$/ }).sort({ code: -1 }).select('code');
  const current = last ? Number(String(last.code).replace('WO-', '')) : 0;
  return `WO-${String(current + 1).padStart(4, '0')}`;
}

export interface WriteOffInput {
  warehouse: string;
  product: string;
  quantity: number;
  kind: WriteOffKind;
  reason: string;
}

/** Units that leave the shelf without being sold. The stock goes out; the value is recorded. */
export async function createWriteOff(input: WriteOffInput, userId: string) {
  const [warehouse, product] = await Promise.all([
    WarehouseModel.findById(input.warehouse),
    ProductModel.findById(input.product),
  ]);
  if (!warehouse) throw new ApiError(422, 'warehouse: no warehouse with that id');
  if (!product) throw new ApiError(422, 'product: no product with that id');

  const code = await nextCode();
  const movement = await recordMovement(
    {
      type: 'out',
      cause: 'damage',
      product: String(product._id),
      warehouse: String(warehouse._id),
      quantity: input.quantity,
      reason: `Write-off ${code}: ${input.reason}`,
      reference: code,
    },
    userId,
  );

  try {
    const row = await WriteOffModel.create({
      code,
      warehouse: warehouse._id,
      product: product._id,
      quantity: input.quantity,
      kind: input.kind,
      value: input.quantity * product.costPrice,
      reason: input.reason,
      createdBy: userId,
    });
    await row.populate([
      { path: 'warehouse', select: 'name code' },
      { path: 'product', select: 'name sku' },
      { path: 'createdBy', select: 'name' },
    ]);
    return toView(row);
  } catch (error) {
    // The stock already left; put it back so the ledger and the record agree.
    await recordMovement(
      {
        type: 'in',
        cause: 'damage',
        product: String(product._id),
        warehouse: String(warehouse._id),
        quantity: input.quantity,
        reason: `Write-off ${code} could not be recorded`,
        reference: code,
      },
      userId,
    );
    void movement;
    throw error;
  }
}

export interface ListWriteOffsQuery extends Page {
  warehouse: string | null;
  product: string | null;
  kind: WriteOffKind | null;
  from: Date | null;
  to: Date | null;
}

export async function listWriteOffs(query: ListWriteOffsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.warehouse) filter.warehouse = query.warehouse;
  if (query.product) filter.product = query.product;
  if (query.kind) filter.kind = query.kind;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    filter.createdAt = range;
  }

  const [items, total] = await Promise.all([
    WriteOffModel.find(filter)
      .populate('warehouse', 'name code')
      .populate('product', 'name sku')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    WriteOffModel.countDocuments(filter),
  ]);
  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

/** What damage is costing us, by kind, over a period. */
export async function writeOffSummary(from: Date, to: Date) {
  const rows = await WriteOffModel.aggregate<{
    _id: WriteOffKind;
    count: number;
    units: number;
    value: number;
  }>([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: '$kind',
        count: { $sum: 1 },
        units: { $sum: '$quantity' },
        value: { $sum: '$value' },
      },
    },
    { $sort: { value: -1 } },
  ]);

  return {
    from,
    to,
    rows: rows.map((row) => ({
      kind: row._id,
      count: row.count,
      units: row.units,
      value: row.value,
    })),
    total: rows.reduce((sum, row) => sum + row.value, 0),
  };
}
