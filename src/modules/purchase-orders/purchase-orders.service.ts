import { Types } from 'mongoose';
import {
  PurchaseOrderModel,
  type PurchaseOrderDocument,
  type PurchaseOrderStatus,
} from '../../models/PurchaseOrder';
import { SupplierModel } from '../../models/Supplier';
import { WarehouseModel } from '../../models/Warehouse';
import { ProductModel } from '../../models/Product';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';
import { recordMovement } from '../movements/movements.service';

export interface ListQuery extends Page {
  status: PurchaseOrderStatus | null;
  supplier: string | null;
  search: string | null;
}

interface Ref {
  _id: Types.ObjectId;
  name?: string;
  code?: string;
  sku?: string;
}

function refView(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const doc = value as Ref;
  return { id: String(doc._id), name: String(doc.name ?? ''), code: doc.code ?? '', sku: doc.sku ?? '' };
}

function toView(order: PurchaseOrderDocument) {
  return {
    id: order.id as string,
    code: order.code,
    supplier: refView(order.supplier),
    warehouse: refView(order.warehouse),
    status: order.status,
    lines: (order.lines ?? []).map((line) => ({
      product: refView(line.product),
      quantity: line.quantity,
      unitCost: line.unitCost,
      total: line.quantity * line.unitCost,
    })),
    total: order.total,
    notes: order.notes ?? '',
    createdBy: refView(order.createdBy),
    receivedAt: order.receivedAt ?? null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export async function listPurchaseOrders(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.supplier) filter.supplier = query.supplier;
  if (query.search) {
    filter.code = new RegExp(escapeRegex(query.search), 'i');
  }

  const [items, total] = await Promise.all([
    PurchaseOrderModel.find(filter)
      .populate('supplier', 'name')
      .populate('warehouse', 'name code')
      .populate('lines.product', 'name sku')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    PurchaseOrderModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function getPurchaseOrder(id: string) {
  const order = await PurchaseOrderModel.findById(id)
    .populate('supplier', 'name')
    .populate('warehouse', 'name code')
    .populate('lines.product', 'name sku')
    .populate('createdBy', 'name');
  if (!order) {
    throw new ApiError(404, 'Purchase order not found');
  }
  return toView(order);
}

export interface PurchaseOrderInput {
  supplier: string;
  warehouse: string;
  lines: { product: string; quantity: number; unitCost: number }[];
  notes?: string;
  status?: 'draft' | 'ordered';
}

async function nextCode(): Promise<string> {
  const count = await PurchaseOrderModel.countDocuments();
  return `PO-${String(count + 1).padStart(4, '0')}`;
}

export async function createPurchaseOrder(input: PurchaseOrderInput, userId: string) {
  const [supplier, warehouse] = await Promise.all([
    SupplierModel.findById(input.supplier),
    WarehouseModel.findById(input.warehouse),
  ]);
  if (!supplier) throw new ApiError(422, 'supplier: no supplier with that id');
  if (!warehouse) throw new ApiError(422, 'warehouse: no warehouse with that id');

  const productIds = input.lines.map((line) => line.product);
  const found = await ProductModel.find({ _id: { $in: productIds } }).select('_id');
  if (found.length !== new Set(productIds).size) {
    throw new ApiError(422, 'lines: one of the products does not exist');
  }

  const total = input.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);

  const order = await PurchaseOrderModel.create({
    code: await nextCode(),
    supplier: input.supplier,
    warehouse: input.warehouse,
    lines: input.lines,
    total,
    notes: input.notes,
    status: input.status ?? 'draft',
    createdBy: userId,
  });

  return getPurchaseOrder(order.id as string);
}

/** draft -> ordered -> received, or cancelled from either open state. */
const TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  draft: ['ordered', 'cancelled'],
  ordered: ['cancelled'],
  received: [],
  cancelled: [],
};

export async function setStatus(id: string, status: 'ordered' | 'cancelled') {
  const order = await PurchaseOrderModel.findById(id);
  if (!order) {
    throw new ApiError(404, 'Purchase order not found');
  }
  if (!TRANSITIONS[order.status].includes(status)) {
    throw new ApiError(409, `A ${order.status} purchase order cannot become ${status}`);
  }
  order.status = status;
  await order.save();
  return getPurchaseOrder(id);
}

/**
 * Receiving is the moment stock actually changes: one "in" movement per line,
 * each pointing back at this order, then the order is closed.
 */
export async function receivePurchaseOrder(id: string, userId: string) {
  const order = await PurchaseOrderModel.findById(id);
  if (!order) {
    throw new ApiError(404, 'Purchase order not found');
  }
  if (order.status === 'received') {
    throw new ApiError(409, 'This purchase order was already received');
  }
  if (order.status === 'cancelled') {
    throw new ApiError(409, 'A cancelled purchase order cannot be received');
  }

  for (const line of order.lines) {
    const movement = await recordMovement(
      {
        type: 'in',
        cause: 'purchase',
        product: String(line.product),
        warehouse: String(order.warehouse),
        quantity: line.quantity,
        unitCost: line.unitCost,
        reason: `Received purchase order ${order.code}`,
        reference: order.code,
        purchaseOrder: order.id as string,
      },
      userId,
    );
  }

  order.status = 'received';
  order.receivedAt = new Date();
  order.receivedBy = new Types.ObjectId(userId);
  await order.save();

  return getPurchaseOrder(id);
}
