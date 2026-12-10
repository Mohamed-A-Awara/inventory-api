import { Types } from 'mongoose';
import { ProductModel } from '../../models/Product';
import { WarehouseModel } from '../../models/Warehouse';
import { StockLevelModel } from '../../models/StockLevel';
import {
  StockMovementModel,
  type MovementCause,
  type MovementType,
  type StockMovementDocument,
} from '../../models/StockMovement';
import { ApiError } from '../../middleware/error';
import type { Page } from '../../utils/validate';

export interface MovementInput {
  type: MovementType;
  product: string;
  warehouse: string;
  quantity: number;
  unitCost?: number;
  unitPrice?: number;
  cause?: MovementCause;
  reason?: string;
  reference?: string;
  purchaseOrder?: string | null;
}

interface PopulatedName {
  name?: string;
  code?: string;
  sku?: string;
}

function nameOf(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  return String((value as PopulatedName).name ?? '');
}

function toView(movement: StockMovementDocument) {
  const user = movement.createdBy as unknown as PopulatedName | null;
  return {
    id: movement.id as string,
    type: movement.type,
    product: {
      id: String((movement.product as unknown as { _id?: unknown })?._id ?? movement.product),
      name: nameOf(movement.product),
      sku: (movement.product as unknown as PopulatedName | null)?.sku ?? '',
    },
    warehouse: {
      id: String((movement.warehouse as unknown as { _id?: unknown })?._id ?? movement.warehouse),
      name: nameOf(movement.warehouse),
      code: (movement.warehouse as unknown as PopulatedName | null)?.code ?? '',
    },
    quantity: movement.quantity,
    resultingQuantity: movement.resultingQuantity,
    unitCost: movement.unitCost ?? null,
    unitPrice: movement.unitPrice ?? null,
    cause: movement.cause,
    reason: movement.reason ?? '',
    reference: movement.reference ?? '',
    createdBy: { id: String((user as unknown as { _id?: unknown })?._id ?? ''), name: nameOf(user) },
    createdAt: movement.createdAt,
  };
}

async function currentQuantity(product: Types.ObjectId, warehouse: Types.ObjectId): Promise<number> {
  const level = await StockLevelModel.findOne({ product, warehouse });
  return level?.quantity ?? 0;
}

/**
 * Applies one movement to the stock level and then writes the ledger line.
 *
 * "out" is a conditional atomic update: the document only changes when it still
 * holds enough, so two cashiers selling the last unit at the same moment cannot
 * both succeed. If the ledger write then fails, the stock change is undone, so
 * the two collections never disagree.
 */
export async function recordMovement(input: MovementInput, userId: string) {
  const product = await ProductModel.findById(input.product);
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }
  const warehouse = await WarehouseModel.findById(input.warehouse);
  if (!warehouse) {
    throw new ApiError(404, 'Warehouse not found');
  }

  const productId = product._id as Types.ObjectId;
  const warehouseId = warehouse._id as Types.ObjectId;

  let resultingQuantity: number;

  if (input.type === 'in') {
    const level = await StockLevelModel.findOneAndUpdate(
      { product: productId, warehouse: warehouseId },
      { $inc: { quantity: input.quantity }, $setOnInsert: { product: productId, warehouse: warehouseId } },
      { new: true, upsert: true },
    );
    resultingQuantity = level.quantity;
  } else if (input.type === 'out') {
    const level = await StockLevelModel.findOneAndUpdate(
      { product: productId, warehouse: warehouseId, quantity: { $gte: input.quantity } },
      { $inc: { quantity: -input.quantity } },
      { new: true },
    );
    if (!level) {
      const available = await currentQuantity(productId, warehouseId);
      throw new ApiError(
        409,
        `Not enough stock in ${warehouse.name}: ${available} available, ${input.quantity} requested`,
      );
    }
    resultingQuantity = level.quantity;
  } else {
    // An adjustment sets the counted quantity; it does not add or remove units.
    const level = await StockLevelModel.findOneAndUpdate(
      { product: productId, warehouse: warehouseId },
      { $set: { quantity: input.quantity }, $setOnInsert: { product: productId, warehouse: warehouseId } },
      { new: true, upsert: true },
    );
    resultingQuantity = level.quantity;
  }

  // Cost and price are captured at the moment of the movement, so a later price
  // change never rewrites yesterday's margin.
  const cause: MovementCause = input.cause ?? 'other';
  const unitCost = input.unitCost ?? (input.type === 'in' ? null : product.costPrice);
  const unitPrice = input.unitPrice ?? (cause === 'sale' ? product.salePrice : null);

  try {
    const movement = await StockMovementModel.create({
      type: input.type,
      product: productId,
      warehouse: warehouseId,
      quantity: input.quantity,
      resultingQuantity,
      unitCost,
      unitPrice,
      cause,
      reason: input.reason,
      reference: input.reference,
      purchaseOrder: input.purchaseOrder ?? null,
      createdBy: userId,
    });

    await movement.populate([
      { path: 'product', select: 'name sku' },
      { path: 'warehouse', select: 'name code' },
      { path: 'createdBy', select: 'name' },
    ]);

    return toView(movement);
  } catch (error) {
    // Put the stock level back where it was: no movement line means no movement.
    const delta =
      input.type === 'in' ? -input.quantity : input.type === 'out' ? input.quantity : 0;
    if (input.type === 'adjustment') {
      await StockLevelModel.updateOne(
        { product: productId, warehouse: warehouseId },
        { $set: { quantity: resultingQuantity - (input.quantity - resultingQuantity) } },
      );
    } else {
      await StockLevelModel.updateOne(
        { product: productId, warehouse: warehouseId },
        { $inc: { quantity: delta } },
      );
    }
    throw error;
  }
}

export interface ListMovementsQuery extends Page {
  product: string | null;
  warehouse: string | null;
  type: MovementType | null;
  cause: MovementCause | null;
  from: Date | null;
  to: Date | null;
}

export async function listMovements(query: ListMovementsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.product) filter.product = query.product;
  if (query.warehouse) filter.warehouse = query.warehouse;
  if (query.type) filter.type = query.type;
  if (query.cause) filter.cause = query.cause;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    filter.createdAt = range;
  }

  const [items, total] = await Promise.all([
    StockMovementModel.find(filter)
      .populate('product', 'name sku')
      .populate('warehouse', 'name code')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    StockMovementModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}
