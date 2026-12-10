import { Types } from 'mongoose';
import { ProductModel } from '../../models/Product';
import { CategoryModel } from '../../models/Category';
import { SupplierModel } from '../../models/Supplier';
import { WarehouseModel } from '../../models/Warehouse';
import { StockLevelModel } from '../../models/StockLevel';
import { StockMovementModel } from '../../models/StockMovement';
import { PurchaseOrderModel } from '../../models/PurchaseOrder';

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

interface StockRow {
  _id: Types.ObjectId;
  quantity: number;
  product?: { costPrice?: number; reorderLevel?: number; name?: string; sku?: string } | null;
}

/**
 * One round trip for everything the dashboard needs, so the first screen does
 * not fire six requests.
 */
export async function overview() {
  const today = startOfToday();

  const [products, activeProducts, categories, suppliers, warehouses] = await Promise.all([
    ProductModel.countDocuments(),
    ProductModel.countDocuments({ active: true }),
    CategoryModel.countDocuments(),
    SupplierModel.countDocuments({ active: true }),
    WarehouseModel.countDocuments({ active: true }),
  ]);

  const stockRows = await StockLevelModel.aggregate<StockRow>([
    {
      $lookup: {
        from: 'products',
        localField: 'product',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    {
      $group: {
        _id: '$product._id',
        quantity: { $sum: '$quantity' },
        product: { $first: '$product' },
      },
    },
  ]);

  let totalUnits = 0;
  let stockValue = 0;
  let lowStockCount = 0;
  for (const row of stockRows) {
    totalUnits += row.quantity;
    stockValue += row.quantity * (row.product?.costPrice ?? 0);
    if (row.quantity <= (row.product?.reorderLevel ?? 0)) lowStockCount += 1;
  }

  const [movementsToday, openOrders] = await Promise.all([
    StockMovementModel.aggregate<{ _id: string; count: number; units: number }>([
      { $match: { createdAt: { $gte: today } } },
      { $group: { _id: '$type', count: { $sum: 1 }, units: { $sum: '$quantity' } } },
    ]),
    PurchaseOrderModel.countDocuments({ status: { $in: ['draft', 'ordered'] } }),
  ]);

  const movementSummary = { in: 0, out: 0, adjustment: 0 };
  for (const row of movementsToday) {
    if (row._id === 'in' || row._id === 'out' || row._id === 'adjustment') {
      movementSummary[row._id] = row.count;
    }
  }

  const recentMovements = await StockMovementModel.find()
    .populate('product', 'name sku')
    .populate('warehouse', 'name code')
    .populate('createdBy', 'name')
    .sort({ createdAt: -1 })
    .limit(8);

  return {
    counts: { products, activeProducts, categories, suppliers, warehouses },
    stock: { totalUnits, stockValue, lowStockCount },
    today: movementSummary,
    openPurchaseOrders: openOrders,
    recentMovements: recentMovements.map((movement) => ({
      id: movement.id as string,
      type: movement.type,
      product: {
        name: (movement.product as unknown as { name?: string } | null)?.name ?? '',
        sku: (movement.product as unknown as { sku?: string } | null)?.sku ?? '',
      },
      warehouse: {
        name: (movement.warehouse as unknown as { name?: string } | null)?.name ?? '',
      },
      quantity: movement.quantity,
      resultingQuantity: movement.resultingQuantity,
      createdAt: movement.createdAt,
    })),
  };
}

/** Stock value split by category or by warehouse. */
export async function stockValue(groupBy: 'category' | 'warehouse') {
  const rows = await StockLevelModel.aggregate<{
    _id: Types.ObjectId;
    units: number;
    value: number;
    name: string;
  }>([
    {
      $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' },
    },
    { $unwind: '$product' },
    {
      $lookup: {
        from: groupBy === 'category' ? 'categories' : 'warehouses',
        localField: groupBy === 'category' ? 'product.category' : 'warehouse',
        foreignField: '_id',
        as: 'group',
      },
    },
    { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$group._id',
        name: { $first: '$group.name' },
        units: { $sum: '$quantity' },
        value: { $sum: { $multiply: ['$quantity', '$product.costPrice'] } },
      },
    },
    { $sort: { value: -1 } },
  ]);

  return rows.map((row) => ({
    id: row._id ? String(row._id) : '',
    name: row.name ?? 'Unassigned',
    units: row.units,
    value: row.value,
  }));
}

/** How much moved on each day in a range, split by direction. */
export async function movementSeries(from: Date, to: Date) {
  const rows = await StockMovementModel.aggregate<{
    _id: { day: string; type: string };
    units: number;
    count: number;
  }>([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: {
          day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          type: '$type',
        },
        units: { $sum: '$quantity' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.day': 1 } },
  ]);

  const byDay = new Map<string, { date: string; in: number; out: number; adjustment: number }>();
  for (const row of rows) {
    const day = row._id.day;
    const entry = byDay.get(day) ?? { date: day, in: 0, out: 0, adjustment: 0 };
    if (row._id.type === 'in' || row._id.type === 'out' || row._id.type === 'adjustment') {
      entry[row._id.type] = row.units;
    }
    byDay.set(day, entry);
  }

  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** Products whose total quantity across all warehouses is at or below the reorder level. */
export async function lowStock() {
  const rows = await StockLevelModel.aggregate<{
    _id: Types.ObjectId;
    quantity: number;
    product: { name?: string; sku?: string; reorderLevel?: number; unit?: string; costPrice?: number };
    warehouses: number;
  }>([
    { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $match: { 'product.active': true } },
    {
      $group: {
        _id: '$product._id',
        quantity: { $sum: '$quantity' },
        warehouses: { $sum: 1 },
        product: { $first: '$product' },
      },
    },
    { $match: { $expr: { $lte: ['$quantity', '$product.reorderLevel'] } } },
    { $sort: { quantity: 1 } },
    { $limit: 50 },
  ]);

  // A product with no stock at all never appears in a stock level document,
  // but it is the most urgent thing to reorder, so it is added here.
  const stockedIds = await StockLevelModel.distinct('product');
  const unstocked = await ProductModel.find({
    active: true,
    _id: { $nin: stockedIds },
    reorderLevel: { $gt: 0 },
  }).limit(50);

  const empty = unstocked.map((product) => ({
    id: product.id as string,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    quantity: 0,
    reorderLevel: product.reorderLevel,
    warehouses: 0,
    shortage: product.reorderLevel,
  }));

  const listed = rows.map((row) => ({
    id: String(row._id),
    name: row.product.name ?? '',
    sku: row.product.sku ?? '',
    unit: row.product.unit ?? 'piece',
    quantity: row.quantity,
    reorderLevel: row.product.reorderLevel ?? 0,
    warehouses: row.warehouses,
    shortage: Math.max(0, (row.product.reorderLevel ?? 0) - row.quantity),
  }));

  return [...empty, ...listed].sort((a, b) => b.shortage - a.shortage);
}
