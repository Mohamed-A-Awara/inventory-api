/**
 * Demo data for local development and screenshots.
 *
 *   npm run seed
 *
 * It refuses to run against NODE_ENV=production unless SEED_FORCE=true, because
 * it creates accounts with known passwords. Everything it writes is obviously
 * sample data, so nothing here can be mistaken for a real product or supplier.
 */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { UserModel } from '../src/models/User';
import { CategoryModel } from '../src/models/Category';
import { SupplierModel } from '../src/models/Supplier';
import { WarehouseModel } from '../src/models/Warehouse';
import { ProductModel } from '../src/models/Product';
import { StockLevelModel } from '../src/models/StockLevel';
import { StockMovementModel } from '../src/models/StockMovement';
import { PurchaseOrderModel } from '../src/models/PurchaseOrder';
import { DepartmentModel } from '../src/models/Department';
import { EmployeeModel } from '../src/models/Employee';
import { ShiftModel } from '../src/models/Shift';
import { AttendanceModel } from '../src/models/Attendance';
import { LeaveRequestModel } from '../src/models/LeaveRequest';
import { CustodyModel } from '../src/models/Custody';
import { CustodyMovementModel } from '../src/models/CustodyMovement';
import { dayKey } from '../src/utils/dates';

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'admin12345';
const TEAM_PASSWORD = process.env.SEED_TEAM_PASSWORD ?? 'team12345';

async function main(): Promise<void> {
  if (env.isProduction && process.env.SEED_FORCE !== 'true') {
    throw new Error('Refusing to seed a production database. Set SEED_FORCE=true if you mean it.');
  }

  await connectDatabase();

  await Promise.all([
    UserModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    SupplierModel.deleteMany({}),
    WarehouseModel.deleteMany({}),
    ProductModel.deleteMany({}),
    StockLevelModel.deleteMany({}),
    StockMovementModel.deleteMany({}),
    PurchaseOrderModel.deleteMany({}),
    DepartmentModel.deleteMany({}),
    EmployeeModel.deleteMany({}),
    ShiftModel.deleteMany({}),
    AttendanceModel.deleteMany({}),
    LeaveRequestModel.deleteMany({}),
    CustodyModel.deleteMany({}),
    CustodyMovementModel.deleteMany({}),
  ]);

  const manager = await UserModel.create({
    name: 'Sample Manager',
    email: 'manager@makhzan.local',
    passwordHash: await bcrypt.hash(TEAM_PASSWORD, 10),
    role: 'manager',
  });
  await UserModel.create({
    name: 'Sample Admin',
    email: 'admin@makhzan.local',
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
    role: 'admin',
  });
  const hr = await UserModel.create({
    name: 'Sample HR',
    email: 'hr@makhzan.local',
    passwordHash: await bcrypt.hash(TEAM_PASSWORD, 10),
    role: 'hr',
  });
  await UserModel.create({
    name: 'Sample Cashier',
    email: 'cashier@makhzan.local',
    passwordHash: await bcrypt.hash(TEAM_PASSWORD, 10),
    role: 'cashier',
  });

  const [drinks, dry, cleaning] = await CategoryModel.create([
    { name: 'Beverages', nameAr: 'مشروبات' },
    { name: 'Dry goods', nameAr: 'بضائع جافة' },
    { name: 'Cleaning', nameAr: 'منظفات' },
  ]);

  const [cairoTraders, deltaFoods, nileSupply] = await SupplierModel.create([
    { name: 'Cairo Traders', contactName: 'Sample Contact', phone: '01000000001', email: 'sales@cairotraders.example' },
    { name: 'Delta Foods', contactName: 'Sample Contact', phone: '01000000002', email: 'orders@deltafoods.example' },
    { name: 'Nile Supply Co', contactName: 'Sample Contact', phone: '01000000003', email: 'hello@nilesupply.example' },
  ]);

  const [mainStore, branchStore] = await WarehouseModel.create([
    { name: 'Main Store', code: 'MAIN', address: 'Sohag' },
    { name: 'Branch Store', code: 'BR01', address: 'Sohag, East' },
  ]);

  const products = await ProductModel.create([
    { sku: 'BEV-001', name: 'Cola 330ml', nameAr: 'كولا ٣٣٠ مل', category: drinks._id, supplier: cairoTraders._id, unit: 'piece', costPrice: 8, salePrice: 12, reorderLevel: 60 },
    { sku: 'BEV-002', name: 'Mineral Water 1.5L', nameAr: 'مياه معدنية ١.٥ لتر', category: drinks._id, supplier: cairoTraders._id, unit: 'piece', costPrice: 4, salePrice: 7, reorderLevel: 80 },
    { sku: 'BEV-003', name: 'Orange Juice 1L', nameAr: 'عصير برتقال ١ لتر', category: drinks._id, supplier: deltaFoods._id, unit: 'piece', costPrice: 14, salePrice: 22, reorderLevel: 30 },
    { sku: 'DRY-001', name: 'Sugar 1kg', nameAr: 'سكر ١ كجم', category: dry._id, supplier: deltaFoods._id, unit: 'kg', costPrice: 22, salePrice: 30, reorderLevel: 40 },
    { sku: 'DRY-002', name: 'Rice 5kg', nameAr: 'أرز ٥ كجم', category: dry._id, supplier: deltaFoods._id, unit: 'pack', costPrice: 95, salePrice: 125, reorderLevel: 25 },
    { sku: 'DRY-003', name: 'Pasta 400g', nameAr: 'مكرونة ٤٠٠ جم', category: dry._id, supplier: cairoTraders._id, unit: 'pack', costPrice: 11, salePrice: 16, reorderLevel: 50 },
    { sku: 'CLN-001', name: 'Dish Soap 1L', nameAr: 'سائل غسيل ١ لتر', category: cleaning._id, supplier: nileSupply._id, unit: 'liter', costPrice: 28, salePrice: 40, reorderLevel: 20 },
    { sku: 'CLN-002', name: 'Floor Cleaner 2L', nameAr: 'منظف أرضيات ٢ لتر', category: cleaning._id, supplier: nileSupply._id, unit: 'liter', costPrice: 45, salePrice: 65, reorderLevel: 15 },
  ]);

  const starting: [number, number, number][] = [
    [0, 0, 120],
    [1, 0, 90],
    [2, 0, 26],
    [3, 0, 150],
    [4, 1, 18],
    [5, 0, 70],
    [6, 1, 12],
    [7, 0, 40],
  ];

  let day = 20;
  for (const [index, warehouseIndex, quantity] of starting) {
    const product = products[index]!;
    const warehouse = warehouseIndex === 0 ? mainStore : branchStore;
    const createdAt = new Date(Date.now() - day * 86_400_000);
    day -= 1;

    await StockLevelModel.create({ product: product._id, warehouse: warehouse._id, quantity });
    await StockMovementModel.create({
      type: 'in',
      product: product._id,
      warehouse: warehouse._id,
      quantity,
      resultingQuantity: quantity,
      unitCost: product.costPrice,
      reason: 'Opening stock',
      reference: 'OPENING',
      createdBy: manager._id,
      createdAt,
    });
  }

  const sales: [number, number, number, number][] = [
    [0, 0, 30, 12],
    [1, 0, 25, 10],
    [3, 0, 40, 8],
    [5, 0, 20, 6],
    [2, 0, 6, 4],
    [4, 1, 4, 3],
    [6, 1, 3, 2],
    [0, 0, 18, 1],
    [7, 0, 10, 1],
  ];

  for (const [index, warehouseIndex, quantity, daysAgo] of sales) {
    const product = products[index]!;
    const warehouse = warehouseIndex === 0 ? mainStore : branchStore;
    const level = await StockLevelModel.findOne({ product: product._id, warehouse: warehouse._id });
    if (!level || level.quantity < quantity) continue;

    level.quantity -= quantity;
    await level.save();
    await StockMovementModel.create({
      type: 'out',
      product: product._id,
      warehouse: warehouse._id,
      quantity,
      resultingQuantity: level.quantity,
      reason: 'Sales',
      reference: `INV-${1000 + index * 7 + daysAgo}`,
      createdBy: manager._id,
      createdAt: new Date(Date.now() - daysAgo * 86_400_000),
    });
  }

  const corrected = await StockLevelModel.findOne({
    product: products[5]!._id,
    warehouse: mainStore._id,
  });
  if (corrected) {
    const counted = corrected.quantity - 3;
    corrected.quantity = counted;
    await corrected.save();
    await StockMovementModel.create({
      type: 'adjustment',
      product: products[5]!._id,
      warehouse: mainStore._id,
      quantity: counted,
      resultingQuantity: counted,
      reason: 'Monthly stock count',
      createdBy: manager._id,
      createdAt: new Date(Date.now() - 2 * 86_400_000),
    });
  }

  await PurchaseOrderModel.create({
    code: 'PO-0001',
    supplier: deltaFoods._id,
    warehouse: mainStore._id,
    status: 'ordered',
    lines: [
      { product: products[3]!._id, quantity: 100, unitCost: 21 },
      { product: products[4]!._id, quantity: 30, unitCost: 92 },
    ],
    total: 100 * 21 + 30 * 92,
    notes: 'Monthly restock',
    createdBy: manager._id,
  });

  await PurchaseOrderModel.create({
    code: 'PO-0002',
    supplier: nileSupply._id,
    warehouse: branchStore._id,
    status: 'draft',
    lines: [{ product: products[6]!._id, quantity: 40, unitCost: 27 }],
    total: 40 * 27,
    createdBy: manager._id,
  });

  // ---- People: departments, employees, shifts, attendance, leave ----
  const [warehouseDept, salesDept, maintenanceDept, adminDept] = await DepartmentModel.create([
    { name: 'Warehouse', nameAr: 'المخزن', description: 'Receiving, storage and issuing stock.' },
    { name: 'Sales', nameAr: 'المبيعات', description: 'Counter and customer orders.' },
    { name: 'Maintenance', nameAr: 'الصيانة', description: 'Tools, equipment and repairs.' },
    { name: 'Administration', nameAr: 'الإدارة', description: 'Accounts, HR and paperwork.' },
  ]);

  const [morning] = await ShiftModel.create([
    { name: 'Morning', startTime: '09:00', endTime: '17:00', graceMinutes: 10 },
    { name: 'Evening', startTime: '17:00', endTime: '23:00', graceMinutes: 15 },
  ]);

  const employees = await EmployeeModel.create([
    { code: 'EMP-0001', name: 'Sara Sample', nameAr: 'سارة', jobTitle: 'Storekeeper', department: warehouseDept._id, phone: '01000000101', email: 'sara.sample@makhzan.local', hireDate: new Date('2024-02-01'), user: manager._id },
    { code: 'EMP-0002', name: 'Omar Sample', nameAr: 'عمر', jobTitle: 'Salesperson', department: salesDept._id, phone: '01000000102', hireDate: new Date('2024-06-15') },
    { code: 'EMP-0003', name: 'Nour Sample', nameAr: 'نور', jobTitle: 'Technician', department: maintenanceDept._id, phone: '01000000103', hireDate: new Date('2025-01-10') },
    { code: 'EMP-0004', name: 'Hana Sample', nameAr: 'هناء', jobTitle: 'HR Officer', department: adminDept._id, phone: '01000000104', hireDate: new Date('2023-09-01'), user: hr._id },
  ]);

  warehouseDept.manager = employees[0]!._id;
  await warehouseDept.save();
  salesDept.manager = employees[1]!._id;
  await salesDept.save();

  // Attendance for the last ten working days, plus today. One late morning, one
  // absence, one approved leave day, and today still open for check-out, so every
  // state shows up in the demo.
  const today = new Date();
  let workingDay = 0;
  const leaveDays: string[] = [];

  for (let back = 10; back >= 0; back -= 1) {
    const date = new Date(today.getTime() - back * 86_400_000);
    if (date.getDay() === 5 && back !== 0) continue;
    workingDay += 1;
    const day = dayKey(date);
    const isToday = back === 0;

    for (const employee of employees) {
      const checkIn = new Date(date);
      const checkOut = new Date(date);
      let status: 'present' | 'late' | 'absent' | 'leave' = 'present';
      let lateMinutes = 0;

      checkIn.setHours(9, 2, 0, 0);
      checkOut.setHours(17, 5, 0, 0);

      if (employee.code === 'EMP-0001' && workingDay === 4) {
        checkIn.setHours(9, 25, 0, 0);
        status = 'late';
        lateMinutes = 15;
      }
      if (employee.code === 'EMP-0002' && workingDay === 7) status = 'absent';
      if (employee.code === 'EMP-0003' && workingDay === 5) status = 'leave';
      // One person has not clocked in yet today, so the check-in button has a job.
      if (isToday && employee.code === 'EMP-0002') continue;

      const away = status === 'absent' || status === 'leave';
      const stillWorking = isToday && !away;
      if (status === 'leave') leaveDays.push(day);

      await AttendanceModel.create({
        employee: employee._id,
        day,
        shift: morning._id,
        checkIn: away ? null : checkIn,
        checkOut: away || stillWorking ? null : checkOut,
        status,
        lateMinutes,
        workedMinutes:
          away || stillWorking
            ? 0
            : Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000),
        note: status === 'leave' ? 'Leave: annual' : undefined,
        createdBy: hr._id,
      });
    }
  }

  await LeaveRequestModel.create({
    employee: employees[2]!._id,
    type: 'annual',
    from: leaveDays[0] ?? dayKey(today),
    to: leaveDays[leaveDays.length - 1] ?? dayKey(today),
    days: Math.max(1, leaveDays.length),
    reason: 'Family trip',
    status: 'approved',
    decidedBy: hr._id,
    decidedAt: new Date(today.getTime() - 6 * 86_400_000),
    decisionNote: 'Approved',
  });
  await LeaveRequestModel.create({
    employee: employees[1]!._id,
    type: 'sick',
    from: dayKey(new Date(today.getTime() + 2 * 86_400_000)),
    to: dayKey(new Date(today.getTime() + 3 * 86_400_000)),
    days: 2,
    reason: 'Doctor appointment',
    status: 'pending',
  });

  // ---- Custody: one open record, one closed with a shortage ----
  async function issueCustody(
    employeeId: mongoose.Types.ObjectId,
    productId: mongoose.Types.ObjectId,
    warehouseId: mongoose.Types.ObjectId,
    quantity: number,
    note: string,
    daysAgo: number,
  ) {
    const level = await StockLevelModel.findOne({ product: productId, warehouse: warehouseId });
    if (!level || level.quantity < quantity) return null;
    level.quantity -= quantity;
    await level.save();

    const issuedAt = new Date(today.getTime() - daysAgo * 86_400_000);
    await StockMovementModel.create({
      type: 'out',
      product: productId,
      warehouse: warehouseId,
      quantity,
      resultingQuantity: level.quantity,
      reason: `Custody issue (${note})`,
      reference: 'CUSTODY',
      createdBy: manager._id,
      createdAt: issuedAt,
    });

    const custody = await CustodyModel.create({
      employee: employeeId,
      product: productId,
      warehouse: warehouseId,
      quantityIssued: quantity,
      note,
      issuedBy: manager._id,
      issuedAt,
    });
    await CustodyMovementModel.create({
      custody: custody._id,
      employee: employeeId,
      product: productId,
      type: 'issue',
      quantity,
      remainingQuantity: quantity,
      reason: note,
      createdBy: manager._id,
      createdAt: issuedAt,
    });
    return custody;
  }

  const openCustody = await issueCustody(
    employees[2]!._id,
    products[6]!._id,
    branchStore._id,
    4,
    'Cleaning round kit',
    7,
  );
  if (openCustody) {
    openCustody.quantityReturned = 1;
    await openCustody.save();
    await CustodyMovementModel.create({
      custody: openCustody._id,
      employee: employees[2]!._id,
      product: products[6]!._id,
      type: 'return',
      quantity: 1,
      remainingQuantity: 3,
      reason: 'One bottle returned unused',
      createdBy: manager._id,
      createdAt: new Date(today.getTime() - 2 * 86_400_000),
    });
  }

  const closedCustody = await issueCustody(
    employees[0]!._id,
    products[7]!._id,
    mainStore._id,
    6,
    'Floor cleaning',
    12,
  );
  if (closedCustody) {
    closedCustody.quantityReturned = 4;
    closedCustody.quantityLost = 2;
    closedCustody.status = 'closed';
    closedCustody.closedAt = new Date(today.getTime() - 5 * 86_400_000);
    await closedCustody.save();

    await CustodyMovementModel.create([
      {
        custody: closedCustody._id,
        employee: employees[0]!._id,
        product: products[7]!._id,
        type: 'return',
        quantity: 4,
        remainingQuantity: 2,
        reason: 'Returned after use',
        createdBy: manager._id,
        createdAt: new Date(today.getTime() - 6 * 86_400_000),
      },
      {
        custody: closedCustody._id,
        employee: employees[0]!._id,
        product: products[7]!._id,
        type: 'loss',
        quantity: 2,
        remainingQuantity: 0,
        reason: 'Two containers leaked in storage',
        createdBy: manager._id,
        createdAt: new Date(today.getTime() - 5 * 86_400_000),
      },
    ]);
  }

  console.log('Seeded demo data:');
  console.log(`  admin@makhzan.local / ${ADMIN_PASSWORD}`);
  console.log(`  manager@makhzan.local / ${TEAM_PASSWORD}`);
  console.log(`  hr@makhzan.local / ${TEAM_PASSWORD}`);
  console.log(`  cashier@makhzan.local / ${TEAM_PASSWORD}`);

  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
