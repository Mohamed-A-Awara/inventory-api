import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Express } from 'express';
import { UserModel, type Role } from '../src/models/User';
import { CategoryModel } from '../src/models/Category';
import { WarehouseModel } from '../src/models/Warehouse';
import { SupplierModel } from '../src/models/Supplier';
import { ProductModel } from '../src/models/Product';

let mongo: MongoMemoryServer | null = null;

export async function startTestApp(): Promise<Express> {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { createApp } = await import('../src/app');
  return createApp();
}

export async function stopTestApp(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}

export async function createUser(
  email: string,
  role: Role,
  password = 'password123',
): Promise<void> {
  const passwordHash = await bcrypt.hash(password, 4);
  await UserModel.create({ name: `Test ${role}`, email, passwordHash, role });
}

export async function signIn(
  app: Express,
  email: string,
  password = 'password123',
): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.accessToken as string;
}

export function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** The pieces most suites need: an admin token plus one of each reference. */
export async function seedBasics(app: Express) {
  const bootstrap = await request(app).post('/api/auth/bootstrap-admin').send({
    name: 'Admin One',
    email: 'admin@example.com',
    password: 'password123',
  });
  const adminToken = bootstrap.body.accessToken as string;

  const category = await CategoryModel.create({ name: 'Beverages', nameAr: 'مشروبات' });
  const warehouse = await WarehouseModel.create({ name: 'Main Store', code: 'MAIN' });
  const supplier = await SupplierModel.create({ name: 'Cairo Traders' });

  return { adminToken, category, warehouse, supplier };
}

export async function createProduct(
  overrides: Partial<{
    sku: string;
    name: string;
    category: mongoose.Types.ObjectId;
    supplier: mongoose.Types.ObjectId;
    costPrice: number;
    salePrice: number;
    reorderLevel: number;
  }> = {},
) {
  const category =
    overrides.category ?? (await CategoryModel.findOne({ name: 'Beverages' }))?._id;
  return ProductModel.create({
    sku: overrides.sku ?? 'SKU-1',
    name: overrides.name ?? 'Cola 330ml',
    category,
    supplier: overrides.supplier ?? null,
    unit: 'piece',
    costPrice: overrides.costPrice ?? 10,
    salePrice: overrides.salePrice ?? 15,
    reorderLevel: overrides.reorderLevel ?? 5,
  });
}
