import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const STOCK_COUNT_STATUSES = ['draft', 'closed'] as const;
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number];

export interface StockCountLine {
  product: Types.ObjectId;
  /** What the system said was on the shelf when the count started. */
  expectedQuantity: number;
  /** What the person actually counted. Empty until the line is filled in. */
  countedQuantity?: number | null;
  difference?: number | null;
}

/**
 * A physical count of one warehouse. It starts as a snapshot of what the system
 * believes, lines get the counted numbers, and closing it writes one adjustment
 * per line that does not match.
 */
export interface StockCount {
  code: string;
  warehouse: Types.ObjectId;
  status: StockCountStatus;
  lines: StockCountLine[];
  note?: string;
  createdBy: Types.ObjectId;
  closedBy?: Types.ObjectId | null;
  closedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<StockCountLine>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    expectedQuantity: { type: Number, required: true, min: 0 },
    countedQuantity: { type: Number, default: null, min: 0 },
    difference: { type: Number, default: null },
  },
  { _id: false },
);

const stockCountSchema = new Schema<StockCount>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    status: { type: String, enum: STOCK_COUNT_STATUSES, default: 'draft', required: true },
    lines: {
      type: [lineSchema],
      required: true,
      validate: (lines: StockCountLine[]) => lines.length > 0,
    },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    closedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

stockCountSchema.index({ status: 1, createdAt: -1 });

export type StockCountDocument = HydratedDocument<StockCount>;

export const StockCountModel = mongoose.model<StockCount>('StockCount', stockCountSchema);
