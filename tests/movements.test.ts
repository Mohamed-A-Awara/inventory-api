import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createProduct, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let managerToken: string;
let cashierToken: string;
let productId: string;
let warehouseId: string;
let secondWarehouseId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  warehouseId = String(seeded.warehouse._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const product = await createProduct({ sku: 'MOV-001', name: 'Water 1L', costPrice: 3 });
  productId = String(product._id);

  const second = await request(app)
    .post('/api/warehouses')
    .set(bearer(adminToken))
    .send({ name: 'Branch Store', code: 'BR01' });
  secondWarehouseId = second.body.id as string;
});

afterAll(async () => {
  await stopTestApp();
});

describe('stock movements', () => {
  it('records stock in and raises the level', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set(bearer(managerToken))
      .send({ type: 'in', product: productId, warehouse: warehouseId, quantity: 50, unitCost: 3 });

    expect(response.status).toBe(201);
    expect(response.body.resultingQuantity).toBe(50);
    expect(response.body.product.name).toBe('Water 1L');
    expect(response.body.createdBy.name).toBe('Test manager');
  });

  it('lets a cashier take stock out', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({ type: 'out', product: productId, warehouse: warehouseId, quantity: 12, reference: 'INV-9' });

    expect(response.status).toBe(201);
    expect(response.body.resultingQuantity).toBe(38);
    expect(response.body.reference).toBe('INV-9');
  });

  it('refuses to take out more than the warehouse holds', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({ type: 'out', product: productId, warehouse: warehouseId, quantity: 500 });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/not enough stock/i);
  });

  it('refuses an empty warehouse even when another warehouse has stock', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({ type: 'out', product: productId, warehouse: secondWarehouseId, quantity: 1 });

    expect(response.status).toBe(409);
  });

  it('keeps adjustments to managers, and needs a reason', async () => {
    const asCashier = await request(app)
      .post('/api/movements')
      .set(bearer(cashierToken))
      .send({ type: 'adjustment', product: productId, warehouse: warehouseId, quantity: 30, reason: 'count' });
    expect(asCashier.status).toBe(403);

    const noReason = await request(app)
      .post('/api/movements')
      .set(bearer(managerToken))
      .send({ type: 'adjustment', product: productId, warehouse: warehouseId, quantity: 30 });
    expect(noReason.status).toBe(422);

    const ok = await request(app)
      .post('/api/movements')
      .set(bearer(managerToken))
      .send({ type: 'adjustment', product: productId, warehouse: warehouseId, quantity: 30, reason: 'Stock count' });
    expect(ok.status).toBe(201);
    expect(ok.body.resultingQuantity).toBe(30);
  });

  it('rejects a zero quantity', async () => {
    const response = await request(app)
      .post('/api/movements')
      .set(bearer(managerToken))
      .send({ type: 'in', product: productId, warehouse: warehouseId, quantity: 0 });
    expect(response.status).toBe(422);
  });

  it('lists the ledger newest first, filtered by product and type', async () => {
    const all = await request(app)
      .get(`/api/movements?product=${productId}`)
      .set(bearer(cashierToken));
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);

    const outOnly = await request(app)
      .get(`/api/movements?product=${productId}&type=out`)
      .set(bearer(adminToken));
    expect(outOnly.body.total).toBe(1);
    expect(outOnly.body.items[0].type).toBe('out');
  });

  it('has no way to edit or delete a movement', async () => {
    const list = await request(app).get('/api/movements').set(bearer(adminToken));
    const id = list.body.items[0].id as string;

    const patch = await request(app)
      .patch(`/api/movements/${id}`)
      .set(bearer(adminToken))
      .send({ quantity: 1 });
    expect(patch.status).toBe(404);

    const remove = await request(app).delete(`/api/movements/${id}`).set(bearer(adminToken));
    expect(remove.status).toBe(404);
  });

  it('reports the stock level per warehouse', async () => {
    const response = await request(app)
      .get(`/api/stock?warehouse=${warehouseId}`)
      .set(bearer(cashierToken));

    expect(response.status).toBe(200);
    expect(response.body.items[0].quantity).toBe(30);
    expect(response.body.items[0].value).toBe(90);
  });
});
