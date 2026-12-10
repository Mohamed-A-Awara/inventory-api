import { Types } from 'mongoose';
import { ProductModel } from '../../models/Product';
import { CategoryModel } from '../../models/Category';
import { SupplierModel } from '../../models/Supplier';
import { WarehouseModel } from '../../models/Warehouse';
import { StockLevelModel } from '../../models/StockLevel';
import { StockMovementModel } from '../../models/StockMovement';
import { PurchaseOrderModel } from '../../models/PurchaseOrder';
import { totalExpenses } from '../expenses/expenses.service';
import { DepartmentModel } from '../../models/Department';
import { EmployeeModel } from '../../models/Employee';
import { AttendanceModel } from '../../models/Attendance';
import { CustodyModel } from '../../models/Custody';
import { ExpenseModel } from '../../models/Expense';
import { dayKey } from '../../utils/dates';

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

interface StockRow {
  _id: Types.ObjectId;
  quantity: number;
  product?: { costPrice?: number; reorderLevel?: number; name?: string; sku?: string } | null;
}

/**
 * One round trip for everything the dashboard needs, so the first screen does
 * not fire six requests.
 */
export async function overview() {
  const today = startOfToday();

  const [products, activeProducts, categories, suppliers, warehouses] = await Promise.all([
    ProductModel.countDocuments(),
    ProductModel.countDocuments({ active: true }),
    CategoryModel.countDocuments(),
    SupplierModel.countDocuments({ active: true }),
    WarehouseModel.countDocuments({ active: true }),
  ]);

  const stockRows = await StockLevelModel.aggregate<StockRow>([
    {
      $lookup: {
        from: 'products',
        localField: 'product',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    {
      $group: {
        _id: '$product._id',
        quantity: { $sum: '$quantity' },
        product: { $first: '$product' },
      },
    },
  ]);

  let totalUnits = 0;
  let stockValue = 0;
  let lowStockCount = 0;
  for (const row of stockRows) {
    totalUnits += row.quantity;
    stockValue += row.quantity * (row.product?.costPrice ?? 0);
    if (row.quantity <= (row.product?.reorderLevel ?? 0)) lowStockCount += 1;
  }

  const [movementsToday, openOrders] = await Promise.all([
    StockMovementModel.aggregate<{ _id: string; count: number; units: number }>([
      { $match: { createdAt: { $gte: today } } },
      { $group: { _id: '$type', count: { $sum: 1 }, units: { $sum: '$quantity' } } },
    ]),
    PurchaseOrderModel.countDocuments({ status: { $in: ['draft', 'ordered'] } }),
  ]);

  const movementSummary = { in: 0, out: 0, adjustment: 0 };
  for (const row of movementsToday) {
    if (row._id === 'in' || row._id === 'out' || row._id === 'adjustment') {
      movementSummary[row._id] = row.count;
    }
  }

  const recentMovements = await StockMovementModel.find()
    .populate('product', 'name sku')
    .populate('warehouse', 'name code')
    .populate('createdBy', 'name')
    .sort({ createdAt: -1 })
    .limit(8);

  return {
    counts: { products, activeProducts, categories, suppliers, warehouses },
    stock: { totalUnits, stockValue, lowStockCount },
    today: movementSummary,
    openPurchaseOrders: openOrders,
    recentMovements: recentMovements.map((movement) => ({
      id: movement.id as string,
      type: movement.type,
      product: {
        name: (movement.product as unknown as { name?: string } | null)?.name ?? '',
        sku: (movement.product as unknown as { sku?: string } | null)?.sku ?? '',
      },
      warehouse: {
        name: (movement.warehouse as unknown as { name?: string } | null)?.name ?? '',
      },
      quantity: movement.quantity,
      resultingQuantity: movement.resultingQuantity,
      createdAt: movement.createdAt,
    })),
  };
}

/** Stock value split by category or by warehouse. */
export async function stockValue(groupBy: 'category' | 'warehouse') {
  const rows = await StockLevelModel.aggregate<{
    _id: Types.ObjectId;
    units: number;
    value: number;
    name: string;
  }>([
    {
      $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' },
    },
    { $unwind: '$product' },
    {
      $lookup: {
        from: groupBy === 'category' ? 'categories' : 'warehouses',
        localField: groupBy === 'category' ? 'product.category' : 'warehouse',
        foreignField: '_id',
        as: 'group',
      },
    },
    { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$group._id',
        name: { $first: '$group.name' },
        units: { $sum: '$quantity' },
        value: { $sum: { $multiply: ['$quantity', '$product.costPrice'] } },
      },
    },
    { $sort: { value: -1 } },
  ]);

  return rows.map((row) => ({
    id: row._id ? String(row._id) : '',
    name: row.name ?? 'Unassigned',
    units: row.units,
    value: row.value,
  }));
}

/** How much moved on each day in a range, split by direction. */
export async function movementSeries(from: Date, to: Date) {
  const rows = await StockMovementModel.aggregate<{
    _id: { day: string; type: string };
    units: number;
    count: number;
  }>([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: {
          day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          type: '$type',
        },
        units: { $sum: '$quantity' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.day': 1 } },
  ]);

  const byDay = new Map<string, { date: string; in: number; out: number; adjustment: number }>();
  for (const row of rows) {
    const day = row._id.day;
    const entry = byDay.get(day) ?? { date: day, in: 0, out: 0, adjustment: 0 };
    if (row._id.type === 'in' || row._id.type === 'out' || row._id.type === 'adjustment') {
      entry[row._id.type] = row.units;
    }
    byDay.set(day, entry);
  }

  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** Products whose total quantity across all warehouses is at or below the reorder level. */
export async function lowStock() {
  const rows = await StockLevelModel.aggregate<{
    _id: Types.ObjectId;
    quantity: number;
    product: { name?: string; sku?: string; reorderLevel?: number; unit?: string; costPrice?: number };
    warehouses: number;
  }>([
    { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $match: { 'product.active': true } },
    {
      $group: {
        _id: '$product._id',
        quantity: { $sum: '$quantity' },
        warehouses: { $sum: 1 },
        product: { $first: '$product' },
      },
    },
    { $match: { $expr: { $lte: ['$quantity', '$product.reorderLevel'] } } },
    { $sort: { quantity: 1 } },
    { $limit: 50 },
  ]);

  // A product with no stock at all never appears in a stock level document,
  // but it is the most urgent thing to reorder, so it is added here.
  const stockedIds = await StockLevelModel.distinct('product');
  const unstocked = await ProductModel.find({
    active: true,
    _id: { $nin: stockedIds },
    reorderLevel: { $gt: 0 },
  }).limit(50);

  const empty = unstocked.map((product) => ({
    id: product.id as string,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    quantity: 0,
    reorderLevel: product.reorderLevel,
    warehouses: 0,
    shortage: product.reorderLevel,
  }));

  const listed = rows.map((row) => ({
    id: String(row._id),
    name: row.product.name ?? '',
    sku: row.product.sku ?? '',
    unit: row.product.unit ?? 'piece',
    quantity: row.quantity,
    reorderLevel: row.product.reorderLevel ?? 0,
    warehouses: row.warehouses,
    shortage: Math.max(0, (row.product.reorderLevel ?? 0) - row.quantity),
  }));

  return [...empty, ...listed].sort((a, b) => b.shortage - a.shortage);
}

interface MarginRow {
  _id: Types.ObjectId;
  unitsSold: number;
  revenue: number;
  cost: number;
  product?: { name?: string; sku?: string } | null;
}

export interface ProductMargin {
  product: { id: string; name: string; sku: string };
  unitsSold: number;
  revenue: number;
  cost: number;
  margin: number;
  marginPercent: number;
}

/**
 * What each product actually earned. Revenue and cost are read from the ledger
 * line, where both were captured at the moment of the sale, so changing a price
 * today never rewrites last month's margin.
 */
export async function marginReport(from: Date, to: Date) {
  const rows = await StockMovementModel.aggregate<MarginRow>([
    { $match: { type: 'out', cause: 'sale', createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: '$product',
        unitsSold: { $sum: '$quantity' },
        revenue: { $sum: { $multiply: ['$quantity', { $ifNull: ['$unitPrice', 0] }] } },
        cost: { $sum: { $multiply: ['$quantity', { $ifNull: ['$unitCost', 0] }] } },
      },
    },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $sort: { revenue: -1 } },
  ]);

  const items: ProductMargin[] = rows.map((row) => {
    const margin = row.revenue - row.cost;
    return {
      product: {
        id: String(row._id),
        name: row.product?.name ?? '',
        sku: row.product?.sku ?? '',
      },
      unitsSold: row.unitsSold,
      revenue: row.revenue,
      cost: row.cost,
      margin,
      marginPercent: row.revenue > 0 ? Math.round((margin / row.revenue) * 1000) / 10 : 0,
    };
  });

  const revenue = items.reduce((sum, row) => sum + row.revenue, 0);
  const cost = items.reduce((sum, row) => sum + row.cost, 0);
  const unitsSold = items.reduce((sum, row) => sum + row.unitsSold, 0);

  return {
    from,
    to,
    items,
    totals: {
      unitsSold,
      revenue,
      cost,
      margin: revenue - cost,
      marginPercent: revenue > 0 ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : 0,
    },
  };
}

/** What buying stock cost in the period, per product. */
export async function purchasesReport(from: Date, to: Date) {
  const rows = await StockMovementModel.aggregate<{
    _id: Types.ObjectId;
    units: number;
    cost: number;
    product?: { name?: string; sku?: string } | null;
  }>([
    { $match: { type: 'in', cause: 'purchase', createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: '$product',
        units: { $sum: '$quantity' },
        cost: { $sum: { $multiply: ['$quantity', { $ifNull: ['$unitCost', 0] }] } },
      },
    },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $sort: { cost: -1 } },
  ]);

  const items = rows.map((row) => ({
    product: { id: String(row._id), name: row.product?.name ?? '', sku: row.product?.sku ?? '' },
    units: row.units,
    cost: row.cost,
  }));

  return {
    from,
    to,
    items,
    totals: {
      units: items.reduce((sum, row) => sum + row.units, 0),
      cost: items.reduce((sum, row) => sum + row.cost, 0),
    },
  };
}

/** Sales margin minus running expenses: the number the owner actually wants. */
export async function profitReport(from: Date, to: Date) {
  const [margin, expenses] = await Promise.all([marginReport(from, to), totalExpenses(from, to)]);
  const gross = margin.totals.margin;
  return {
    from,
    to,
    revenue: margin.totals.revenue,
    costOfGoodsSold: margin.totals.cost,
    grossMargin: gross,
    expenses,
    netProfit: gross - expenses,
    marginPercent: margin.totals.marginPercent,
  };
}

interface DepartmentRow {
  department: { id: string; name: string };
  employees: number;
  activeEmployees: number;
  present: number;
  late: number;
  absent: number;
  leave: number;
  workedHours: number;
  custodyHeld: number;
  custodyLost: number;
  expenses: number;
}

/**
 * One line per department: how many people it has, how they turned up, what they
 * hold and what it spent. The manager's version of "how is my department doing".
 */
export async function departmentReport(from: Date, to: Date): Promise<DepartmentRow[]> {
  const fromDay = dayKey(from);
  const toDay = dayKey(to);

  const [departments, attendance, employees, custody, expenses] = await Promise.all([
    DepartmentModel.find().sort({ name: 1 }).select('name'),
    AttendanceModel.aggregate<{
      _id: Types.ObjectId;
      present: number;
      late: number;
      absent: number;
      leave: number;
      workedMinutes: number;
    }>([
      { $match: { day: { $gte: fromDay, $lte: toDay } } },
      {
        $lookup: {
          from: 'employees',
          localField: 'employee',
          foreignField: '_id',
          as: 'person',
        },
      },
      { $unwind: '$person' },
      {
        $group: {
          _id: '$person.department',
          present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
          leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
          workedMinutes: { $sum: '$workedMinutes' },
        },
      },
    ]),
    EmployeeModel.aggregate<{ _id: Types.ObjectId; count: number; active: number }>([
      {
        $group: {
          _id: '$department',
          count: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        },
      },
    ]),
    CustodyModel.aggregate<{
      _id: Types.ObjectId;
      issued: number;
      returned: number;
      lost: number;
    }>([
      {
        $lookup: {
          from: 'employees',
          localField: 'employee',
          foreignField: '_id',
          as: 'person',
        },
      },
      { $unwind: '$person' },
      {
        $group: {
          _id: '$person.department',
          issued: { $sum: '$quantityIssued' },
          returned: { $sum: '$quantityReturned' },
          lost: { $sum: '$quantityLost' },
        },
      },
    ]),
    ExpenseModel.aggregate<{ _id: Types.ObjectId; amount: number }>([
      { $match: { date: { $gte: from, $lte: to }, department: { $ne: null } } },
      { $group: { _id: '$department', amount: { $sum: '$amount' } } },
    ]),
  ]);

  const attendanceBy = new Map(attendance.map((row) => [String(row._id), row]));
  const employeesBy = new Map(employees.map((row) => [String(row._id), row]));
  const custodyBy = new Map(custody.map((row) => [String(row._id), row]));
  const expensesBy = new Map(expenses.map((row) => [String(row._id), row.amount]));

  return departments.map((department) => {
    const id = String(department._id);
    const presence = attendanceBy.get(id);
    const people = employeesBy.get(id);
    const held = custodyBy.get(id);
    return {
      department: { id, name: department.name },
      employees: people?.count ?? 0,
      activeEmployees: people?.active ?? 0,
      present: presence?.present ?? 0,
      late: presence?.late ?? 0,
      absent: presence?.absent ?? 0,
      leave: presence?.leave ?? 0,
      workedHours: Math.round(((presence?.workedMinutes ?? 0) / 60) * 10) / 10,
      custodyHeld:
        (held?.issued ?? 0) - (held?.returned ?? 0) - (held?.lost ?? 0),
      custodyLost: held?.lost ?? 0,
      expenses: expensesBy.get(id) ?? 0,
    };
  });
}
