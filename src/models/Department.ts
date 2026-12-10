import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Department {
  name: string;
  nameAr?: string;
  description?: string;
  manager?: Types.ObjectId | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const departmentSchema = new Schema<Department>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    nameAr: { type: String, trim: true },
    description: { type: String, trim: true },
    manager: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export type DepartmentDocument = HydratedDocument<Department>;

export const DepartmentModel = mongoose.model<Department>('Department', departmentSchema);
