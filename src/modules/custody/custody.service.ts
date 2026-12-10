import { Types } from 'mongoose';
import { CustodyModel, type CustodyDocument } from '../../models/Custody';
import { CustodyMovementModel } from '../../models/CustodyMovement';
import { EmployeeModel } from '../../models/Employee';
import { ProductModel } from '../../models/Product';
import { WarehouseModel } from '../../models/Warehouse';
import { ApiError } from '../../middleware/error';
import { recordMovement } from '../movements/movements.service';
import { escapeRegex, type Page } from '../../utils/validate';

interface Named {
  _id?: unknown;
  name?: string;
  code?: string;
  sku?: string;
}

function ref(value: unknown): { id: string; name: string; code: string } | null {
  if (!value || typeof value !== 'object') return null;
  const named = value as Named;
  return { id: String(named._id ?? ''), name: String(named.name ?? ''), code: named.code ?? '' };
}

function toView(custody: CustodyDocument) {
  const product = ref(custody.product);
  const remaining = custody.quantityIssued - custody.quantityReturned - custody.quantityLost;
  return {
    id: custody.id as string,
    employee: ref(custody.employee),
    product: product ? { ...product, sku: (custody.product as unknown as Named)?.sku ?? '' } : null,
    warehouse: ref(custody.warehouse),
    quantityIssued: custody.quantityIssued,
    quantityReturned: custody.quantityReturned,
    quantityLost: custody.quantityLost,
    remaining,
    status: custody.status,
    note: custody.note ?? '',
    issuedBy: ref(custody.issuedBy),
    issuedAt: custody.issuedAt,
    closedAt: custody.closedAt ?? null,
  };
}

async function load(id: string) {
  const custody = await CustodyModel.findById(id)
    .populate('employee', 'name code')
    .populate('product', 'name sku')
    .populate('warehouse', 'name code')
    .populate('issuedBy', 'name');
  if (!custody) throw new ApiError(404, 'Custody record not found');
  return custody;
}

function remainingOf(custody: CustodyDocument): number {
  return custody.quantityIssued - custody.quantityReturned - custody.quantityLost;
}

export interface IssueInput {
  employee: string;
  product: string;
  warehouse: string;
  quantity: number;
  note?: string;
}

/**
 * Handing stock to a person is a real stock movement out of the warehouse plus a
 * custody record that makes them answerable for it. If the custody record cannot
 * be written, the stock goes straight back in, so the two never disagree.
 */
export async function issueCustody(input: IssueInput, userId: string) {
  const employee = await EmployeeModel.findById(input.employee);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (employee.status === 'terminated') {
    throw new ApiError(409, 'This employee is no longer with the company');
  }
  const product = await ProductModel.findById(input.product);
  if (!product) throw new ApiError(404, 'Product not found');
  const warehouse = await WarehouseModel.findById(input.warehouse);
  if (!warehouse) throw new ApiError(404, 'Warehouse not found');

  const movement = await recordMovement(
    {
      type: 'out',
      cause: 'custody',
      product: input.product,
      warehouse: input.warehouse,
      quantity: input.quantity,
      reason: `Custody issue to ${employee.name} (${employee.code})`,
      reference: 'CUSTODY',
    },
    userId,
  );

  let custody: CustodyDocument | null = null;
  try {
    custody = await CustodyModel.create({
      employee: employee._id,
      product: product._id,
      warehouse: warehouse._id,
      quantityIssued: input.quantity,
      note: input.note,
      issuedBy: new Types.ObjectId(userId),
    });
    await CustodyMovementModel.create({
      custody: custody._id,
      employee: employee._id,
      product: product._id,
      type: 'issue',
      quantity: input.quantity,
      remainingQuantity: input.quantity,
      reason: input.note,
      createdBy: userId,
    });
  } catch (error) {
    if (custody) await CustodyModel.findByIdAndDelete(custody._id);
    await recordMovement(
      {
        type: 'in',
        cause: 'custody',
        product: input.product,
        warehouse: input.warehouse,
        quantity: input.quantity,
        reason: `Reversal of custody issue (${movement.id})`,
        reference: 'CUSTODY',
      },
      userId,
    );
    throw error;
  }

  return toView(await load(String(custody._id)));
}

export async function returnCustody(
  id: string,
  quantity: number,
  reason: string | undefined,
  userId: string,
) {
  const custody = await CustodyModel.findById(id);
  if (!custody) throw new ApiError(404, 'Custody record not found');
  if (custody.status !== 'open') throw new ApiError(409, 'This custody record is already closed');

  const remaining = remainingOf(custody);
  if (quantity > remaining) {
    throw new ApiError(409, `Only ${remaining} unit(s) are still with this employee`);
  }

  const employee = await EmployeeModel.findById(custody.employee).select('name code');
  await recordMovement(
    {
      type: 'in',
      cause: 'custody',
      product: String(custody.product),
      warehouse: String(custody.warehouse),
      quantity,
      reason: `Custody return from ${employee?.name ?? 'employee'}`,
      reference: 'CUSTODY',
    },
    userId,
  );

  custody.quantityReturned += quantity;
  if (remaining - quantity === 0) {
    custody.status = 'closed';
    custody.closedAt = new Date();
  }
  await custody.save();

  await CustodyMovementModel.create({
    custody: custody._id,
    employee: custody.employee,
    product: custody.product,
    type: 'return',
    quantity,
    remainingQuantity: remainingOf(custody),
    reason,
    createdBy: userId,
  });

  return toView(await load(id));
}

/**
 * Writes off units the employee cannot hand back. The stock already left the
 * warehouse when it was issued, so this changes nothing in the stock ledger; it
 * records that this person is the one responsible for the shortage.
 */
export async function writeOffCustody(id: string, quantity: number, reason: string, userId: string) {
  const custody = await CustodyModel.findById(id);
  if (!custody) throw new ApiError(404, 'Custody record not found');
  if (custody.status !== 'open') throw new ApiError(409, 'This custody record is already closed');

  const remaining = remainingOf(custody);
  if (quantity > remaining) {
    throw new ApiError(409, `Only ${remaining} unit(s) are still with this employee`);
  }

  custody.quantityLost += quantity;
  if (remaining - quantity === 0) {
    custody.status = 'closed';
    custody.closedAt = new Date();
  }
  await custody.save();

  await CustodyMovementModel.create({
    custody: custody._id,
    employee: custody.employee,
    product: custody.product,
    type: 'loss',
    quantity,
    remainingQuantity: remainingOf(custody),
    reason,
    createdBy: userId,
  });

  return toView(await load(id));
}

export interface ListCustodyQuery extends Page {
  employee: string | null;
  product: string | null;
  warehouse: string | null;
  status: 'open' | 'closed' | null;
  search: string | null;
}

export async function listCustody(query: ListCustodyQuery) {
  const filter: Record<string, unknown> = {};
  if (query.employee) filter.employee = query.employee;
  if (query.product) filter.product = query.product;
  if (query.warehouse) filter.warehouse = query.warehouse;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    const employees = await EmployeeModel.find({
      $or: [{ name: pattern }, { code: pattern }],
    }).distinct('_id');
    filter.employee = { $in: employees };
  }

  const [items, total] = await Promise.all([
    CustodyModel.find(filter)
      .populate('employee', 'name code')
      .populate('product', 'name sku')
      .populate('warehouse', 'name code')
      .populate('issuedBy', 'name')
      .sort({ issuedAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    CustodyModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export interface CustodyBalance {
  employee: { id: string; name: string; code: string };
  openRecords: number;
  quantityIssued: number;
  quantityReturned: number;
  quantityLost: number;
  stillHeld: number;
}

/**
 * Who is holding what, and who owes for a shortage: one line per employee with
 * the units still in their hands and the units written off against them.
 */
export async function custodyBalances(employeeId: string | null): Promise<CustodyBalance[]> {
  const match: Record<string, unknown> = employeeId
    ? { employee: new Types.ObjectId(employeeId) }
    : {};
  const rows = await CustodyModel.aggregate<{
    _id: Types.ObjectId;
    openRecords: number;
    quantityIssued: number;
    quantityReturned: number;
    quantityLost: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$employee',
        openRecords: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        quantityIssued: { $sum: '$quantityIssued' },
        quantityReturned: { $sum: '$quantityReturned' },
        quantityLost: { $sum: '$quantityLost' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const employees = await EmployeeModel.find({ _id: { $in: rows.map((row) => row._id) } }).select(
    'name code',
  );
  const byId = new Map(employees.map((employee) => [String(employee._id), employee]));

  return rows.map((row) => {
    const employee = byId.get(String(row._id));
    return {
      employee: { id: String(row._id), name: employee?.name ?? '', code: employee?.code ?? '' },
      openRecords: row.openRecords,
      quantityIssued: row.quantityIssued,
      quantityReturned: row.quantityReturned,
      quantityLost: row.quantityLost,
      stillHeld: row.quantityIssued - row.quantityReturned - row.quantityLost,
    };
  });
}

export async function custodyHistory(custodyId: string) {
  const custody = await load(custodyId);
  const movements = await CustodyMovementModel.find({ custody: custody._id })
    .populate('createdBy', 'name')
    .sort({ createdAt: 1 });
  return {
    custody: toView(custody),
    movements: movements.map((movement) => ({
      id: movement.id as string,
      type: movement.type,
      quantity: movement.quantity,
      remainingQuantity: movement.remainingQuantity,
      reason: movement.reason ?? '',
      createdBy: ref(movement.createdBy),
      createdAt: movement.createdAt,
    })),
  };
}
