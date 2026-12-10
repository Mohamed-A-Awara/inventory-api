import { Types } from 'mongoose';
import { StockLevelModel } from '../../models/StockLevel';
import { ProductModel } from '../../models/Product';
import { escapeRegex, type Page } from '../../utils/validate';

export interface StockQuery extends Page {
  warehouse: string | null;
  search: string | null;
  lowOnly: boolean;
}

interface ProductRef {
  _id: Types.ObjectId;
  name?: string;
  sku?: string;
  unit?: string;
  reorderLevel?: number;
  costPrice?: number;
}

interface WarehouseRef {
  _id: Types.ObjectId;
  name?: string;
  code?: string;
}

function productOf(value: unknown): ProductRef | null {
  return value && typeof value === 'object' ? (value as ProductRef) : null;
}

function warehouseOf(value: unknown): WarehouseRef | null {
  return value && typeof value === 'object' ? (value as WarehouseRef) : null;
}

/** Every (product, warehouse) pair that holds stock, with its value at cost. */
export async function listStock(query: StockQuery) {
  const filter: Record<string, unknown> = {};
  if (query.warehouse) filter.warehouse = query.warehouse;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    const products = await ProductModel.find({
      $or: [{ name: pattern }, { nameAr: pattern }, { sku: pattern }, { barcode: pattern }],
    }).select('_id');
    filter.product = { $in: products.map((product) => product._id) };
  }

  const [levels, total] = await Promise.all([
    StockLevelModel.find(filter)
      .populate('product', 'name sku unit reorderLevel costPrice')
      .populate('warehouse', 'name code')
      .sort({ quantity: -1 })
      .skip(query.skip)
      .limit(query.limit),
    StockLevelModel.countDocuments(filter),
  ]);

  const items = levels
    .map((level) => {
      const product = productOf(level.product);
      const warehouse = warehouseOf(level.warehouse);
      if (!product || !warehouse) return null;
      return {
        id: level.id as string,
        product: {
          id: String(product._id),
          name: product.name ?? '',
          sku: product.sku ?? '',
          unit: product.unit ?? 'piece',
          reorderLevel: product.reorderLevel ?? 0,
        },
        warehouse: { id: String(warehouse._id), name: warehouse.name ?? '', code: warehouse.code ?? '' },
        quantity: level.quantity,
        value: level.quantity * (product.costPrice ?? 0),
        updatedAt: level.updatedAt,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return {
    items: query.lowOnly
      ? items.filter((row) => row.quantity <= row.product.reorderLevel)
      : items,
    total,
    page: query.page,
    limit: query.limit,
  };
}
