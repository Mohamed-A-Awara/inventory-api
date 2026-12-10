import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const EXPENSE_CATEGORIES = [
  'rent',
  'salaries',
  'utilities',
  'transport',
  'maintenance',
  'supplies',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/**
 * Money that leaves the business without buying stock: rent, wages, electricity,
 * fuel. Stock purchases are already in the movement ledger, so they are not
 * repeated here.
 */
export interface Expense {
  date: Date;
  category: ExpenseCategory;
  amount: number;
  description: string;
  /** Optional, so spending can be read per department. */
  department?: Types.ObjectId | null;
  supplier?: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<Expense>(
  {
    date: { type: Date, required: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

expenseSchema.index({ date: -1 });
expenseSchema.index({ category: 1, date: -1 });

export type ExpenseDocument = HydratedDocument<Expense>;

export const ExpenseModel = mongoose.model<Expense>('Expense', expenseSchema);
