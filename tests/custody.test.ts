import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { StockLevelModel } from '../src/models/StockLevel';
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
let cashierToken: string;
let employeeId: string;
let productId: string;
let warehouseId: string;
let custodyId: string;

async function level(): Promise<number> {
  const row = await StockLevelModel.findOne({ product: productId, warehouse: warehouseId });
  return row?.quantity ?? 0;
}

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  warehouseId = String(seeded.warehouse._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const product = await createProduct({ sku: 'CUS-001', name: 'Drill 18V', costPrice: 400 });
  productId = String(product._id);

  const department = await request(app)
    .post('/api/departments')
    .set(bearer(adminToken))
    .send({ name: 'Maintenance' });

  const employee = await request(app)
    .post('/api/employees')
    .set(bearer(adminToken))
    .send({
      name: 'Sara Sample',
      jobTitle: 'Technician',
      department: department.body.id,
      hireDate: '2026-02-01',
    });
  employeeId = employee.body.id as string;

  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: productId, warehouse: warehouseId, quantity: 20, unitCost: 400 });
});

afterAll(async () => {
  await stopTestApp();
});

describe('custody', () => {
  it('takes stock out of the warehouse and puts it in a person hands', async () => {
    const response = await request(app)
      .post('/api/custody')
      .set(bearer(managerToken))
      .send({
        employee: employeeId,
        product: productId,
        warehouse: warehouseId,
        quantity: 5,
        note: 'Site kit',
      });

    expect(response.status).toBe(201);
    expect(response.body.quantityIssued).toBe(5);
    expect(response.body.remaining).toBe(5);
    expect(response.body.status).toBe('open');
    expect(response.body.employee.name).toBe('Sara Sample');
    custodyId = response.body.id as string;

    expect(await level()).toBe(15);
  });

  it('refuses to issue more than the warehouse holds', async () => {
    const response = await request(app)
      .post('/api/custody')
      .set(bearer(managerToken))
      .send({ employee: employeeId, product: productId, warehouse: warehouseId, quantity: 500 });
    expect(response.status).toBe(409);
    expect(await level()).toBe(15);
  });

  it('returns part of it and puts the stock back', async () => {
    const response = await request(app)
      .post(`/api/custody/${custodyId}/return`)
      .set(bearer(managerToken))
      .send({ quantity: 2, reason: 'Returned after the job' });

    expect(response.status).toBe(200);
    expect(response.body.quantityReturned).toBe(2);
    expect(response.body.remaining).toBe(3);
    expect(await level()).toBe(17);
  });

  it('refuses to return more than the person holds', async () => {
    const response = await request(app)
      .post(`/api/custody/${custodyId}/return`)
      .set(bearer(managerToken))
      .send({ quantity: 9 });
    expect(response.status).toBe(409);
  });

  it('writes off a shortage against the person holding it', async () => {
    const response = await request(app)
      .post(`/api/custody/${custodyId}/loss`)
      .set(bearer(managerToken))
      .send({ quantity: 1, reason: 'Broken on site' });

    expect(response.status).toBe(200);
    expect(response.body.quantityLost).toBe(1);
    expect(response.body.remaining).toBe(2);
    // A write-off records responsibility; the units already left the warehouse.
    expect(await level()).toBe(17);
  });

  it('closes the record when nothing is left in hand', async () => {
    const response = await request(app)
      .post(`/api/custody/${custodyId}/return`)
      .set(bearer(managerToken))
      .send({ quantity: 2 });

    expect(response.status).toBe(200);
    expect(response.body.remaining).toBe(0);
    expect(response.body.status).toBe('closed');
    expect(await level()).toBe(19);

    const again = await request(app)
      .post(`/api/custody/${custodyId}/return`)
      .set(bearer(managerToken))
      .send({ quantity: 1 });
    expect(again.status).toBe(409);
  });

  it('keeps the full history of one record', async () => {
    const response = await request(app)
      .get(`/api/custody/${custodyId}/history`)
      .set(bearer(cashierToken));

    expect(response.status).toBe(200);
    expect(response.body.movements).toHaveLength(4);
    expect(
      (response.body.movements as { type: string }[]).map((movement) => movement.type),
    ).toEqual(['issue', 'return', 'loss', 'return']);
    expect(response.body.movements[3].remainingQuantity).toBe(0);
  });

  it('shows who still holds what and who owes for a shortage', async () => {
    const response = await request(app).get('/api/custody/balances').set(bearer(adminToken));

    expect(response.status).toBe(200);
    const rows = response.body.items as {
      employee: { id: string };
      quantityIssued: number;
      quantityReturned: number;
      quantityLost: number;
      stillHeld: number;
    }[];
    const row = rows.find((item) => item.employee.id === employeeId);
    expect(row).toBeDefined();
    expect(row?.quantityIssued).toBe(5);
    expect(row?.quantityReturned).toBe(4);
    expect(row?.quantityLost).toBe(1);
    expect(row?.stillHeld).toBe(0);
  });

  it('keeps a cashier from issuing custody', async () => {
    const response = await request(app)
      .post('/api/custody')
      .set(bearer(cashierToken))
      .send({ employee: employeeId, product: productId, warehouse: warehouseId, quantity: 1 });
    expect(response.status).toBe(403);
  });
});
