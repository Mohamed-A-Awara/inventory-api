import mongoose, { Schema, type HydratedDocument } from 'mongoose';

export interface Warehouse {
  name: string;
  code: string;
  address?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const warehouseSchema = new Schema<Warehouse>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    address: { type: String, trim: true },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export type WarehouseDocument = HydratedDocument<Warehouse>;

export const WarehouseModel = mongoose.model<Warehouse>('Warehouse', warehouseSchema);
