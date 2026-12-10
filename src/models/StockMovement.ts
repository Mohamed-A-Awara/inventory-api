import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const MOVEMENT_TYPES = ['in', 'out', 'adjustment'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/**
 * Why the stock moved. The type says direction; the cause says the business
 * reason, which is what the margin and purchase reports group by.
 */
export const MOVEMENT_CAUSES = [
  'purchase',
  'sale',
  'transfer',
  'custody',
  'damage',
  'count',
  'supplier_return',
  'other',
] as const;
export type MovementCause = (typeof MOVEMENT_CAUSES)[number];

/**
 * One line of the stock ledger. Movements are append-only: there is no update
 * or delete route, so the history always says who changed what and when.
 */
export interface StockMovement {
  type: MovementType;
  product: Types.ObjectId;
  warehouse: Types.ObjectId;
  /** How many units went in, went out, or were counted during an adjustment. */
  quantity: number;
  /** The quantity this warehouse held immediately after the movement. */
  resultingQuantity: number;
  unitCost?: number | null;
  /** What the unit sold for, on a sale: revenue = quantity x unitPrice. */
  unitPrice?: number | null;
  cause: MovementCause;
  reason?: string;
  /** Free text: an invoice number, a delivery note, a PO code. */
  reference?: string;
  purchaseOrder?: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const stockMovementSchema = new Schema<StockMovement>(
  {
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    quantity: { type: Number, required: true, min: 0 },
    resultingQuantity: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, default: null, min: 0 },
    unitPrice: { type: Number, default: null, min: 0 },
    cause: { type: String, enum: MOVEMENT_CAUSES, default: 'other', required: true },
    reason: { type: String, trim: true },
    reference: { type: String, trim: true },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

stockMovementSchema.index({ createdAt: -1 });
stockMovementSchema.index({ product: 1, createdAt: -1 });
stockMovementSchema.index({ warehouse: 1, createdAt: -1 });
stockMovementSchema.index({ cause: 1, createdAt: -1 });

export type StockMovementDocument = HydratedDocument<StockMovement>;

export const StockMovementModel = mongoose.model<StockMovement>(
  'StockMovement',
  stockMovementSchema,
);
