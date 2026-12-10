import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const WRITE_OFF_KINDS = ['damaged', 'expired', 'lost', 'other'] as const;
export type WriteOffKind = (typeof WRITE_OFF_KINDS)[number];

/**
 * Stock that leaves the shelf without being sold: broken, expired, lost. The
 * ledger records the movement; this document says why, and by whom.
 */
export interface WriteOff {
  code: string;
  warehouse: Types.ObjectId;
  product: Types.ObjectId;
  quantity: number;
  kind: WriteOffKind;
  /** Value at cost, captured when the units were written off. */
  value: number;
  reason: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const writeOffSchema = new Schema<WriteOff>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    kind: { type: String, enum: WRITE_OFF_KINDS, required: true },
    value: { type: Number, required: true, min: 0, default: 0 },
    reason: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

writeOffSchema.index({ kind: 1, createdAt: -1 });

export type WriteOffDocument = HydratedDocument<WriteOff>;

export const WriteOffModel = mongoose.model<WriteOff>('WriteOff', writeOffSchema);
