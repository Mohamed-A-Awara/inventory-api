import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

/**
 * The quantity of one product in one warehouse. It is a separate document so a
 * single atomic update can never leave the same product counted twice, and so
 * the (product, warehouse) pair is unique by construction.
 */
export interface StockLevel {
  product: Types.ObjectId;
  warehouse: Types.ObjectId;
  quantity: number;
  updatedAt: Date;
}

const stockLevelSchema = new Schema<StockLevel>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    quantity: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

stockLevelSchema.index({ product: 1, warehouse: 1 }, { unique: true });

export type StockLevelDocument = HydratedDocument<StockLevel>;

export const StockLevelModel = mongoose.model<StockLevel>('StockLevel', stockLevelSchema);
