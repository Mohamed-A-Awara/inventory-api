import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const SUPPLIER_RETURN_STATUSES = ['draft', 'completed', 'cancelled'] as const;
export type SupplierReturnStatus = (typeof SUPPLIER_RETURN_STATUSES)[number];

export interface SupplierReturnLine {
  product: Types.ObjectId;
  quantity: number;
  unitCost: number;
}

/** Goods going back to the supplier: wrong item, short shelf life, damaged on arrival. */
export interface SupplierReturn {
  code: string;
  supplier: Types.ObjectId;
  warehouse: Types.ObjectId;
  status: SupplierReturnStatus;
  lines: SupplierReturnLine[];
  total: number;
  reason: string;
  createdBy: Types.ObjectId;
  completedBy?: Types.ObjectId | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<SupplierReturnLine>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const supplierReturnSchema = new Schema<SupplierReturn>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    status: { type: String, enum: SUPPLIER_RETURN_STATUSES, default: 'draft', required: true },
    lines: {
      type: [lineSchema],
      required: true,
      validate: (lines: SupplierReturnLine[]) => lines.length > 0,
    },
    total: { type: Number, required: true, min: 0, default: 0 },
    reason: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

supplierReturnSchema.index({ status: 1, createdAt: -1 });

export type SupplierReturnDocument = HydratedDocument<SupplierReturn>;

export const SupplierReturnModel = mongoose.model<SupplierReturn>(
  'SupplierReturn',
  supplierReturnSchema,
);
