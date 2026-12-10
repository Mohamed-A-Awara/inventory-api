import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const CUSTODY_STATUSES = ['open', 'closed'] as const;
export type CustodyStatus = (typeof CUSTODY_STATUSES)[number];

/**
 * Stock that left the warehouse in someone's hands. The stock ledger records the
 * movement; this document is what makes the person accountable for it, including
 * anything they cannot hand back.
 */
export interface Custody {
  employee: Types.ObjectId;
  product: Types.ObjectId;
  warehouse: Types.ObjectId;
  quantityIssued: number;
  quantityReturned: number;
  /** Units written off while in this person's custody: the shortage they owe. */
  quantityLost: number;
  status: CustodyStatus;
  note?: string;
  issuedBy: Types.ObjectId;
  issuedAt: Date;
  closedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const custodySchema = new Schema<Custody>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    quantityIssued: { type: Number, required: true, min: 1 },
    quantityReturned: { type: Number, default: 0, min: 0 },
    quantityLost: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: CUSTODY_STATUSES, default: 'open', required: true },
    note: { type: String, trim: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    issuedAt: { type: Date, default: Date.now, required: true },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

custodySchema.index({ employee: 1, status: 1 });
custodySchema.index({ product: 1, status: 1 });

export type CustodyDocument = HydratedDocument<Custody>;

export const CustodyModel = mongoose.model<Custody>('Custody', custodySchema);
