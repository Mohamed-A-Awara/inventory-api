import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const TRANSFER_STATUSES = ['draft', 'sent', 'received', 'cancelled'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export interface TransferLine {
  product: Types.ObjectId;
  quantity: number;
}

/**
 * Stock moving from one warehouse to another. Sending it takes the units out of
 * the source warehouse (they are on the road, in nobody's shelf), and receiving
 * it puts them into the destination. A draft touches nothing.
 */
export interface Transfer {
  code: string;
  from: Types.ObjectId;
  to: Types.ObjectId;
  status: TransferStatus;
  lines: TransferLine[];
  note?: string;
  createdBy: Types.ObjectId;
  sentBy?: Types.ObjectId | null;
  sentAt?: Date | null;
  receivedBy?: Types.ObjectId | null;
  receivedAt?: Date | null;
  cancelledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<TransferLine>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const transferSchema = new Schema<Transfer>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    from: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    to: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    status: { type: String, enum: TRANSFER_STATUSES, default: 'draft', required: true },
    lines: {
      type: [lineSchema],
      required: true,
      validate: (lines: TransferLine[]) => lines.length > 0,
    },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sentBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    sentAt: { type: Date, default: null },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    receivedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

transferSchema.index({ status: 1, createdAt: -1 });

export type TransferDocument = HydratedDocument<Transfer>;

export const TransferModel = mongoose.model<Transfer>('Transfer', transferSchema);
