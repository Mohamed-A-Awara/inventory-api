import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const UNITS = ['piece', 'box', 'kg', 'liter', 'pack', 'meter'] as const;
export type Unit = (typeof UNITS)[number];

export interface Product {
  sku: string;
  name: string;
  nameAr?: string;
  description?: string;
  category: Types.ObjectId;
  supplier?: Types.ObjectId | null;
  unit: Unit;
  /** What one unit costs us. Stock value is quantity x costPrice. */
  costPrice: number;
  /** What one unit sells for. */
  salePrice: number;
  /** Total quantity at or below this across all warehouses is "low stock". */
  reorderLevel: number;
  barcode?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<Product>(
  {
    sku: { type: String, required: true, trim: true, uppercase: true, unique: true },
    name: { type: String, required: true, trim: true },
    nameAr: { type: String, trim: true },
    description: { type: String, trim: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    unit: { type: String, enum: UNITS, default: 'piece', required: true },
    costPrice: { type: Number, required: true, min: 0, default: 0 },
    salePrice: { type: Number, required: true, min: 0, default: 0 },
    reorderLevel: { type: Number, required: true, min: 0, default: 0 },
    barcode: { type: String, trim: true },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

productSchema.index({ name: 1 });
productSchema.index({ nameAr: 1 });
// A barcode belongs to exactly one product, but not every product has one.
productSchema.index({ barcode: 1 }, { unique: true, sparse: true });

export type ProductDocument = HydratedDocument<Product>;

export const ProductModel = mongoose.model<Product>('Product', productSchema);
