import mongoose, { Schema, type HydratedDocument } from 'mongoose';

export interface Category {
  name: string;
  nameAr?: string;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<Category>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    nameAr: { type: String, trim: true },
    description: { type: String, trim: true },
  },
  { timestamps: true },
);

export type CategoryDocument = HydratedDocument<Category>;

export const CategoryModel = mongoose.model<Category>('Category', categorySchema);
