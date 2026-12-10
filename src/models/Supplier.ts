import mongoose, { Schema, type HydratedDocument } from 'mongoose';

export interface Supplier {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const supplierSchema = new Schema<Supplier>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    contactName: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    address: { type: String, trim: true },
    notes: { type: String, trim: true },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export type SupplierDocument = HydratedDocument<Supplier>;

export const SupplierModel = mongoose.model<Supplier>('Supplier', supplierSchema);
