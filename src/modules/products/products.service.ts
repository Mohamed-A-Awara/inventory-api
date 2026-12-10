import { Types } from 'mongoose';
import { ProductModel, type ProductDocument } from '../../models/Product';
import { CategoryModel } from '../../models/Category';
import { SupplierModel } from '../../models/Supplier';
import { StockLevelModel } from '../../models/StockLevel';
import { StockMovementModel } from '../../models/StockMovement';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
  category: string | null;
  supplier: string | null;
  active: boolean | null;
}

interface PopulatedRef {
  _id: Types.ObjectId;
  name?: string;
  nameAr?: string;
  code?: string;
}

function refView(value: unknown): { id: string; name: string } | null {
  if (!value || typeof value !== 'object') return null;
  const doc = value as PopulatedRef;
  return { id: String(doc._id), name: String(doc.name ?? '') };
}

export function toProductView(product: ProductDocument, totalQuantity?: number) {
  return {
    id: product.id as string,
    sku: product.sku,
    name: product.name,
    nameAr: product.nameAr ?? '',
    description: product.description ?? '',
    category: refView(product.category),
    supplier: refView(product.supplier),
    unit: product.unit,
    costPrice: product.costPrice,
    salePrice: product.salePrice,
    reorderLevel: product.reorderLevel,
    barcode: product.barcode ?? '',
    active: product.active,
    totalQuantity: totalQuantity ?? 0,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

/** Sum the quantity of many products in one query instead of one per product. */
async function quantitiesFor(productIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (productIds.length === 0) return new Map();
  const rows = await StockLevelModel.aggregate<{ _id: Types.ObjectId; total: number }>([
    { $match: { product: { $in: productIds } } },
    { $group: { _id: '$product', total: { $sum: '$quantity' } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.total]));
}

export async function listProducts(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { nameAr: pattern }, { sku: pattern }, { barcode: pattern }];
  }
  if (query.category) filter.category = query.category;
  if (query.supplier) filter.supplier = query.supplier;
  if (query.active !== null) filter.active = query.active;

  const [items, total] = await Promise.all([
    ProductModel.find(filter)
      .populate('category', 'name nameAr')
      .populate('supplier', 'name')
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    ProductModel.countDocuments(filter),
  ]);

  const quantities = await quantitiesFor(items.map((item) => item._id as Types.ObjectId));

  return {
    items: items.map((item) => toProductView(item, quantities.get(String(item._id)) ?? 0)),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getProduct(id: string) {
  const product = await ProductModel.findById(id)
    .populate('category', 'name nameAr')
    .populate('supplier', 'name');
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  const levels = await StockLevelModel.find({ product: id })
    .populate('warehouse', 'name code')
    .sort({ quantity: -1 });

  const stock = levels.map((level) => {
    const populated = level.warehouse as unknown as
      | { _id: Types.ObjectId; name?: string; code?: string }
      | null;
    const warehouse = populated
      ? { id: String(populated._id), name: String(populated.name ?? ''), code: populated.code ?? '' }
      : null;
    return {
      warehouse,
      quantity: level.quantity,
      value: level.quantity * product.costPrice,
      updatedAt: level.updatedAt,
    };
  });

  return {
    ...toProductView(product, stock.reduce((sum, row) => sum + row.quantity, 0)),
    stock,
  };
}

export interface ProductInput {
  sku: string;
  name: string;
  nameAr?: string;
  description?: string;
  category: string;
  supplier?: string | null;
  unit?: string;
  costPrice: number;
  salePrice: number;
  reorderLevel?: number;
  barcode?: string;
  active?: boolean;
}

async function assertReferences(category: string, supplier?: string | null) {
  const categoryExists = await CategoryModel.exists({ _id: category });
  if (!categoryExists) {
    throw new ApiError(422, 'category: no category with that id');
  }
  if (supplier) {
    const supplierExists = await SupplierModel.exists({ _id: supplier });
    if (!supplierExists) {
      throw new ApiError(422, 'supplier: no supplier with that id');
    }
  }
}

/** An empty barcode is no barcode: it must not collide with another empty one. */
function cleanBarcode(input: { barcode?: string }): void {
  if (input.barcode === '') delete input.barcode;
}

export async function createProduct(input: ProductInput) {
  await assertReferences(input.category, input.supplier);
  const existing = await ProductModel.findOne({ sku: input.sku.toUpperCase() });
  if (existing) {
    throw new ApiError(409, 'A product with that SKU already exists');
  }
  cleanBarcode(input);
  if (input.barcode) {
    const sameBarcode = await ProductModel.findOne({ barcode: input.barcode });
    if (sameBarcode) {
      throw new ApiError(409, `That barcode is already on ${sameBarcode.name}`);
    }
  }
  const product = await ProductModel.create(input);
  return getProduct(product.id as string);
}

export async function updateProduct(id: string, input: Partial<ProductInput>) {
  const product = await ProductModel.findById(id);
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }
  if (input.category !== undefined || input.supplier !== undefined) {
    await assertReferences(
      input.category ?? String(product.category),
      input.supplier === undefined
        ? product.supplier
          ? String(product.supplier)
          : null
        : input.supplier,
    );
  }

  cleanBarcode(input);
  if (input.barcode) {
    const sameBarcode = await ProductModel.findOne({ barcode: input.barcode, _id: { $ne: id } });
    if (sameBarcode) {
      throw new ApiError(409, `That barcode is already on ${sameBarcode.name}`);
    }
  }

  const fields: (keyof ProductInput)[] = [
    'sku',
    'name',
    'nameAr',
    'description',
    'category',
    'supplier',
    'unit',
    'costPrice',
    'salePrice',
    'reorderLevel',
    'barcode',
    'active',
  ];
  for (const field of fields) {
    const value = input[field];
    if (value !== undefined) {
      // The fields are validated by zod before they reach the model.
      (product as unknown as Record<string, unknown>)[field] = value;
    }
  }
  await product.save();
  return getProduct(product.id as string);
}

/** A product with ledger history is never deleted, only deactivated. */
export async function deleteProduct(id: string): Promise<void> {
  const movements = await StockMovementModel.countDocuments({ product: id });
  if (movements > 0) {
    throw new ApiError(
      409,
      'This product has stock history. Deactivate it instead of deleting it.',
    );
  }
  const deleted = await ProductModel.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Product not found');
  }
}

/**
 * The scanner path: a barcode goes in, the product and its stock come out. This
 * is what a barcode reader at the counter uses, and it saves typing a SKU.
 */
export async function getProductByBarcode(barcode: string) {
  const product = await ProductModel.findOne({ barcode: barcode.trim() });
  if (!product) {
    throw new ApiError(404, `No product has the barcode ${barcode}`);
  }
  return getProduct(product.id as string);
}
