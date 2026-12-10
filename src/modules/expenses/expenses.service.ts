import { Types } from 'mongoose';
import {
  ExpenseModel,
  type ExpenseCategory,
  type ExpenseDocument,
} from '../../models/Expense';
import { DepartmentModel } from '../../models/Department';
import { SupplierModel } from '../../models/Supplier';
import { ApiError } from '../../middleware/error';
import type { Page } from '../../utils/validate';

function ref(value: unknown): { id: string; name: string } | null {
  if (!value || typeof value !== 'object') return null;
  const named = value as { _id?: unknown; name?: string };
  return { id: String(named._id ?? ''), name: String(named.name ?? '') };
}

function toView(row: ExpenseDocument) {
  return {
    id: row.id as string,
    date: row.date,
    category: row.category,
    amount: row.amount,
    description: row.description,
    department: ref(row.department),
    supplier: ref(row.supplier),
    createdBy: ref(row.createdBy),
    createdAt: row.createdAt,
  };
}

const POPULATE = [
  { path: 'department', select: 'name' },
  { path: 'supplier', select: 'name' },
  { path: 'createdBy', select: 'name' },
];

export interface ListExpensesQuery extends Page {
  category: ExpenseCategory | null;
  department: string | null;
  from: Date | null;
  to: Date | null;
}

export async function listExpenses(query: ListExpensesQuery) {
  const filter: Record<string, unknown> = {};
  if (query.category) filter.category = query.category;
  if (query.department) filter.department = query.department;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    filter.date = range;
  }

  const [items, total, sums] = await Promise.all([
    ExpenseModel.find(filter)
      .populate(POPULATE)
      .sort({ date: -1 })
      .skip(query.skip)
      .limit(query.limit),
    ExpenseModel.countDocuments(filter),
    ExpenseModel.aggregate<{ _id: null; amount: number }>([
      { $match: filter },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]),
  ]);

  return {
    items: items.map(toView),
    total,
    page: query.page,
    limit: query.limit,
    sum: sums[0]?.amount ?? 0,
  };
}

export interface ExpenseInput {
  date: Date | string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  department?: string | null;
  supplier?: string | null;
}

async function assertRefs(input: Partial<ExpenseInput>): Promise<void> {
  if (input.department) {
    const exists = await DepartmentModel.exists({ _id: input.department });
    if (!exists) throw new ApiError(422, 'department: no department with that id');
  }
  if (input.supplier) {
    const exists = await SupplierModel.exists({ _id: input.supplier });
    if (!exists) throw new ApiError(422, 'supplier: no supplier with that id');
  }
}

export async function createExpense(input: ExpenseInput, userId: string) {
  await assertRefs(input);
  const row = await ExpenseModel.create({ ...input, createdBy: userId });
  await row.populate(POPULATE);
  return toView(row);
}

export async function updateExpense(id: string, input: Partial<ExpenseInput>) {
  const row = await ExpenseModel.findById(id);
  if (!row) throw new ApiError(404, 'Expense not found');
  await assertRefs(input);

  if (input.date !== undefined) row.date = new Date(input.date);
  if (input.category !== undefined) row.category = input.category;
  if (input.amount !== undefined) row.amount = input.amount;
  if (input.description !== undefined) row.description = input.description;
  if (input.department !== undefined) {
    row.department = input.department
      ? (input.department as unknown as Types.ObjectId)
      : null;
  }
  if (input.supplier !== undefined) {
    row.supplier = input.supplier ? (input.supplier as unknown as Types.ObjectId) : null;
  }
  await row.save();
  await row.populate(POPULATE);
  return toView(row);
}

export async function deleteExpense(id: string): Promise<void> {
  const deleted = await ExpenseModel.findByIdAndDelete(id);
  if (!deleted) throw new ApiError(404, 'Expense not found');
}

export interface ExpenseSummary {
  from: Date;
  to: Date;
  total: number;
  rows: { category: ExpenseCategory; count: number; amount: number }[];
  months: { month: string; amount: number }[];
}

/** Where the money went, by category and by month, for one period. */
export async function expenseSummary(from: Date, to: Date): Promise<ExpenseSummary> {
  const [byCategory, byMonth] = await Promise.all([
    ExpenseModel.aggregate<{ _id: ExpenseCategory; count: number; amount: number }>([
      { $match: { date: { $gte: from, $lte: to } } },
      { $group: { _id: '$category', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    ExpenseModel.aggregate<{ _id: string; amount: number }>([
      { $match: { date: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$date' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    from,
    to,
    total: byCategory.reduce((sum, row) => sum + row.amount, 0),
    rows: byCategory.map((row) => ({ category: row._id, count: row.count, amount: row.amount })),
    months: byMonth.map((row) => ({ month: row._id, amount: row.amount })),
  };
}

export async function totalExpenses(from: Date, to: Date): Promise<number> {
  const rows = await ExpenseModel.aggregate<{ _id: null; amount: number }>([
    { $match: { date: { $gte: from, $lte: to } } },
    { $group: { _id: null, amount: { $sum: '$amount' } } },
  ]);
  return rows[0]?.amount ?? 0;
}
