import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const EMPLOYEE_STATUSES = ['active', 'on_leave', 'terminated'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export interface Employee {
  /** The number the place uses for this person, e.g. EMP-0007. */
  code: string;
  name: string;
  nameAr?: string;
  jobTitle: string;
  department: Types.ObjectId;
  phone?: string;
  email?: string;
  hireDate: Date;
  status: EmployeeStatus;
  /** The login account this person signs in with, when they have one. */
  user?: Types.ObjectId | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const employeeSchema = new Schema<Employee>(
  {
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    name: { type: String, required: true, trim: true },
    nameAr: { type: String, trim: true },
    jobTitle: { type: String, required: true, trim: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    hireDate: { type: Date, required: true },
    status: { type: String, enum: EMPLOYEE_STATUSES, default: 'active', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

employeeSchema.index({ name: 1 });
employeeSchema.index({ department: 1, status: 1 });

export type EmployeeDocument = HydratedDocument<Employee>;

export const EmployeeModel = mongoose.model<Employee>('Employee', employeeSchema);
