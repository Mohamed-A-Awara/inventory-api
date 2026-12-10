import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { UserModel } from '../src/models/User';
import {
  bearer,
  createProduct,
  createUser,
  seedBasics,
  signIn,
  startTestApp,
  stopTestApp,
} from './helpers';

let app: Express;
let adminToken: string;
let managerToken: string;
let accountantToken: string;
let warehouseToken: string;
let cashierToken: string;
let productId: string;
let warehouseId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  warehouseId = String(seeded.warehouse._id);

  await createUser('manager@example.com', 'manager');
  await createUser('accountant@example.com', 'accountant');
  await createUser('warehouse@example.com', 'warehouse');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  accountantToken = await signIn(app, 'accountant@example.com');
  warehouseToken = await signIn(app, 'warehouse@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const product = await createProduct({
    sku: 'FIN-001',
    name: 'Paint tin',
    costPrice: 10,
    salePrice: 15,
  });
  productId = String(product._id);

  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: productId, warehouse: warehouseId, quantity: 20, unitCost: 10 });
});

afterAll(async () => {
  await stopTestApp();
});

describe('expenses', () => {
  let expenseId: string;

  it('records an expense with its category', async () => {
    const response = await request(app)
      .post('/api/expenses')
      .set(bearer(accountantToken))
      .send({
        date: new Date().toISOString(),
        category: 'utilities',
        amount: 300,
        description: 'Electricity bill',
      });

    expect(response.status).toBe(201);
    expect(response.body.amount).toBe(300);
    expenseId = response.body.id as string;
  });

  it('adds up what was spent in the period', async () => {
    const response = await request(app).get('/api/expenses').set(bearer(accountantToken));
    expect(response.status).toBe(200);
    expect(response.body.sum).toBe(300);

    const summary = await request(app).get('/api/expenses/summary').set(bearer(managerToken));
    expect(summary.status).toBe(200);
    expect(summary.body.total).toBe(300);
    expect(summary.body.rows[0].category).toBe('utilities');
  });

  it('updates an expense', async () => {
    const response = await request(app)
      .patch(`/api/expenses/${expenseId}`)
      .set(bearer(accountantToken))
      .send({ amount: 320 });
    expect(response.status).toBe(200);
    expect(response.body.amount).toBe(320);
  });

  it('keeps a cashier and a warehouse keeper out of the money screens', async () => {
    const asCashier = await request(app).get('/api/expenses').set(bearer(cashierToken));
    expect(asCashier.status).toBe(403);

    const asWarehouse = await request(app).get('/api/expenses').set(bearer(warehouseToken));
    expect(asWarehouse.status).toBe(403);

    const create = await request(app)
      .post('/api/expenses')
      .set(bearer(warehouseToken))
      .send({ date: new Date().toISOString(), category: 'rent', amount: 10, description: 'No' });
    expect(create.status).toBe(403);
  });

  it('lets only an admin delete an expense', async () => {
    const asManager = await request(app)
      .delete(`/api/expenses/${expenseId}`)
      .set(bearer(managerToken));
    expect(asManager.status).toBe(403);

    const asAdmin = await request(app).delete(`/api/expenses/${expenseId}`).set(bearer(adminToken));
    expect(asAdmin.status).toBe(204);
  });
});

describe('margin and profit', () => {
  it('prices a sale at the price of the day and reports the margin', async () => {
    const sale = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({ type: 'out', product: productId, warehouse: warehouseId, quantity: 4 });

    expect(sale.status).toBe(201);
    expect(sale.body.cause).toBe('sale');
    expect(sale.body.unitPrice).toBe(15);
    expect(sale.body.unitCost).toBe(10);

    const response = await request(app).get('/api/reports/margin').set(bearer(accountantToken));
    expect(response.status).toBe(200);
    expect(response.body.totals.unitsSold).toBe(4);
    expect(response.body.totals.revenue).toBe(60);
    expect(response.body.totals.cost).toBe(40);
    expect(response.body.totals.margin).toBe(20);
    expect(response.body.items[0].marginPercent).toBe(33.3);
  });

  it('reports what buying stock cost', async () => {
    const response = await request(app).get('/api/reports/purchases').set(bearer(accountantToken));
    expect(response.status).toBe(200);
    expect(response.body.totals.units).toBe(20);
    expect(response.body.totals.cost).toBe(200);
  });

  it('takes expenses off the gross margin to get net profit', async () => {
    await request(app)
      .post('/api/expenses')
      .set(bearer(accountantToken))
      .send({
        date: new Date().toISOString(),
        category: 'transport',
        amount: 50,
        description: 'Delivery fuel',
      });

    const response = await request(app).get('/api/reports/profit').set(bearer(managerToken));
    expect(response.status).toBe(200);
    expect(response.body.grossMargin).toBe(20);
    expect(response.body.expenses).toBe(50);
    expect(response.body.netProfit).toBe(-30);
  });

  it('keeps a warehouse keeper out of the money reports', async () => {
    const response = await request(app).get('/api/reports/profit').set(bearer(warehouseToken));
    expect(response.status).toBe(403);
  });
});

describe('department report', () => {
  it('gives one line per department', async () => {
    const department = await request(app)
      .post('/api/departments')
      .set(bearer(managerToken))
      .send({ name: 'Painting' });

    await request(app)
      .post('/api/employees')
      .set(bearer(managerToken))
      .send({
        name: 'Sara Sample',
        jobTitle: 'Painter',
        department: department.body.id,
        hireDate: '2026-01-05',
      });

    const response = await request(app).get('/api/reports/departments').set(bearer(managerToken));
    expect(response.status).toBe(200);
    const row = (response.body.rows as { department: { name: string }; employees: number }[]).find(
      (item) => item.department.name === 'Painting',
    );
    expect(row).toBeDefined();
    expect(row?.employees).toBe(1);
  });
});

describe('wider permissions', () => {
  it('lets an admin give one person one extra ability', async () => {
    const cashier = await UserModel.findOne({ email: 'cashier@example.com' });

    const blocked = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({
        type: 'adjustment',
        product: productId,
        warehouse: warehouseId,
        quantity: 15,
        reason: 'Recount',
      });
    expect(blocked.status).toBe(403);

    const granted = await request(app)
      .patch(`/api/users/${String(cashier?._id)}`)
      .set(bearer(adminToken))
      .send({ permissions: ['stock.adjust'] });
    expect(granted.status).toBe(200);
    expect(granted.body.permissions).toContain('stock.adjust');

    // The token carries the permissions, so signing in again applies them.
    const freshToken = await signIn(app, 'cashier@example.com');
    const allowed = await request(app)
      .post('/api/movements')
      .set(bearer(freshToken))
      .send({
        type: 'adjustment',
        product: productId,
        warehouse: warehouseId,
        quantity: 15,
        reason: 'Recount',
      });
    expect(allowed.status).toBe(201);
    expect(allowed.body.cause).toBe('count');
  });

  it('gives the warehouse role the stock jobs without the money ones', async () => {
    const transfer = await request(app)
      .post('/api/transfers')
      .set(bearer(warehouseToken))
      .send({ from: warehouseId, to: warehouseId, lines: [{ product: productId, quantity: 1 }] });
    // Same warehouse is refused, but not for lack of permission.
    expect(transfer.status).toBe(422);

    const expenses = await request(app).get('/api/expenses').set(bearer(warehouseToken));
    expect(expenses.status).toBe(403);
  });
});

describe('employee self-service', () => {
  let employeeUserId: string;
  let selfToken: string;

  it('links a login to an employee record', async () => {
    await createUser('sara@example.com', 'cashier');
    const user = await UserModel.findOne({ email: 'sara@example.com' });
    employeeUserId = String(user?._id);

    const department = await request(app)
      .post('/api/departments')
      .set(bearer(managerToken))
      .send({ name: 'Front desk' });

    const employee = await request(app)
      .post('/api/employees')
      .set(bearer(managerToken))
      .send({
        name: 'Sara Sample',
        jobTitle: 'Cashier',
        department: department.body.id,
        hireDate: '2026-02-01',
        user: employeeUserId,
      });
    expect(employee.status).toBe(201);

    selfToken = await signIn(app, 'sara@example.com');
  });

  it('lets that person see their own days', async () => {
    const response = await request(app).get('/api/attendance/me').set(bearer(selfToken));
    expect(response.status).toBe(200);
    expect(response.body.employee.name).toBe('Sara Sample');
    expect(response.body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('lets that person clock themselves in and out', async () => {
    const checkIn = await request(app)
      .post('/api/attendance/me/check-in')
      .set(bearer(selfToken))
      .send({});
    expect(checkIn.status).toBe(201);
    expect(checkIn.body.status).toBe('present');

    const twice = await request(app)
      .post('/api/attendance/me/check-in')
      .set(bearer(selfToken))
      .send({});
    expect(twice.status).toBe(409);

    const checkOut = await request(app).post('/api/attendance/me/check-out').set(bearer(selfToken));
    expect(checkOut.status).toBe(200);
    expect(checkOut.body.checkOut).toBeTruthy();
  });

  it('lets that person ask for leave, still pending for HR', async () => {
    const today = new Date();
    const from = new Date(today.getTime() + 5 * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(today.getTime() + 6 * 86_400_000).toISOString().slice(0, 10);

    const response = await request(app)
      .post('/api/leaves/me')
      .set(bearer(selfToken))
      .send({ type: 'annual', from, to, reason: 'Wedding' });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('pending');

    const mine = await request(app).get('/api/leaves/me').set(bearer(selfToken));
    expect(mine.status).toBe(200);
    expect(mine.body.items).toHaveLength(1);
  });

  it('refuses self-service for an account with no employee record', async () => {
    const response = await request(app)
      .post('/api/attendance/me/check-in')
      .set(bearer(cashierToken))
      .send({});
    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/not linked/i);
  });
});
