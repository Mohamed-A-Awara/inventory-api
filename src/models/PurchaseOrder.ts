import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const PO_STATUSES = ['draft', 'ordered', 'received', 'cancelled'] as const;
export type PurchaseOrderStatus = (typeof PO_STATUSES)[number];

export interface PurchaseOrderLine {
  product: Types.ObjectId;
  quantity: number;
  unitCost: number;
}

/**
 * What we asked a supplier to send us. Receiving it is the only thing that
 * changes stock: the order itself is just an intention until it arrives.
 */
export interface PurchaseOrder {
  code: string;
  supplier: Types.ObjectId;
  warehouse: Types.ObjectId;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  total: number;
  notes?: string;
  createdBy: Types.ObjectId;
  receivedBy?: Types.ObjectId | null;
  receivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<PurchaseOrderLine>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const purchaseOrderSchema = new Schema<PurchaseOrder>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    status: { type: String, enum: PO_STATUSES, default: 'draft', required: true },
    lines: { type: [lineSchema], required: true, validate: (lines: PurchaseOrderLine[]) => lines.length > 0 },
    total: { type: Number, required: true, min: 0, default: 0 },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    receivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

purchaseOrderSchema.index({ status: 1, createdAt: -1 });

export type PurchaseOrderDocument = HydratedDocument<PurchaseOrder>;

export const PurchaseOrderModel = mongoose.model<PurchaseOrder>(
  'PurchaseOrder',
  purchaseOrderSchema,
);
