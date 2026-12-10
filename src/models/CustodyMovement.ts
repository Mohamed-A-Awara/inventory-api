import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const CUSTODY_MOVEMENT_TYPES = ['issue', 'return', 'loss'] as const;
export type CustodyMovementType = (typeof CUSTODY_MOVEMENT_TYPES)[number];

/** Append-only: what happened to one custody, and how much the person still holds. */
export interface CustodyMovement {
  custody: Types.ObjectId;
  employee: Types.ObjectId;
  product: Types.ObjectId;
  type: CustodyMovementType;
  quantity: number;
  /** Units the employee still holds after this movement. */
  remainingQuantity: number;
  reason?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const custodyMovementSchema = new Schema<CustodyMovement>(
  {
    custody: { type: Schema.Types.ObjectId, ref: 'Custody', required: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    type: { type: String, enum: CUSTODY_MOVEMENT_TYPES, required: true },
    quantity: { type: Number, required: true, min: 1 },
    remainingQuantity: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

custodyMovementSchema.index({ employee: 1, createdAt: -1 });
custodyMovementSchema.index({ custody: 1, createdAt: 1 });

export type CustodyMovementDocument = HydratedDocument<CustodyMovement>;

export const CustodyMovementModel = mongoose.model<CustodyMovement>(
  'CustodyMovement',
  custodyMovementSchema,
);
