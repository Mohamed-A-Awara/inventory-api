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

  console.log('Seeded demo data:');
  console.log(`  admin@makhzan.local / ${ADMIN_PASSWORD}`);
  console.log(`  manager@makhzan.local / ${TEAM_PASSWORD}`);
  console.log(`  cashier@makhzan.local / ${TEAM_PASSWORD}`);

  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
