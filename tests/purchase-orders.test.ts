import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createProduct, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let managerToken: string;
let cashierToken: string;
let supplierId: string;
let warehouseId: string;
let productId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  supplierId = String(seeded.supplier._id);
  warehouseId = String(seeded.warehouse._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const product = await createProduct({ sku: 'PO-001', name: 'Sugar 1kg', costPrice: 20 });
  productId = String(product._id);
});

afterAll(async () => {
  await stopTestApp();
});

describe('purchase orders', () => {
  it('creates a draft order with a running code and a computed total', async () => {
    const response = await request(app)
      .post('/api/purchase-orders')
      .set(bearer(managerToken))
      .send({
        supplier: supplierId,
        warehouse: warehouseId,
        lines: [{ product: productId, quantity: 100, unitCost: 18 }],
        notes: 'Monthly restock',
      });

    expect(response.status).toBe(201);
    expect(response.body.code).toMatch(/^PO-\d{4}$/);
    expect(response.body.status).toBe('draft');
    expect(response.body.total).toBe(1800);
    expect(response.body.lines[0].product.name).toBe('Sugar 1kg');
  });

  it('keeps cashiers out', async () => {
    const list = await request(app).get('/api/purchase-orders').set(bearer(cashierToken));
    expect(list.status).toBe(403);

    const create = await request(app)
      .post('/api/purchase-orders')
      .set(bearer(cashierToken))
      .send({ supplier: supplierId, warehouse: warehouseId, lines: [{ product: productId, quantity: 1, unitCost: 1 }] });
    expect(create.status).toBe(403);
  });

  it('rejects an empty line list and an unknown product', async () => {
    const empty = await request(app)
      .post('/api/purchase-orders')
      .set(bearer(managerToken))
      .send({ supplier: supplierId, warehouse: warehouseId, lines: [] });
    expect(empty.status).toBe(422);

    const unknown = await request(app)
      .post('/api/purchase-orders')
      .set(bearer(managerToken))
      .send({
        supplier: supplierId,
        warehouse: warehouseId,
        lines: [{ product: '64b7f7f7f7f7f7f7f7f7f7f7', quantity: 1, unitCost: 1 }],
      });
    expect(unknown.status).toBe(422);
  });

  it('marks an order as ordered, then receives it into stock once', async () => {
    const list = await request(app).get('/api/purchase-orders').set(bearer(managerToken));
    const id = list.body.items[0].id as string;

    const ordered = await request(app)
      .patch(`/api/purchase-orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'ordered' });
    expect(ordered.status).toBe(200);
    expect(ordered.body.status).toBe('ordered');

    const received = await request(app)
      .post(`/api/purchase-orders/${id}/receive`)
      .set(bearer(managerToken));
    expect(received.status).toBe(200);
    expect(received.body.status).toBe('received');
    expect(received.body.receivedAt).toBeTruthy();

    const stock = await request(app)
      .get(`/api/stock?warehouse=${warehouseId}`)
      .set(bearer(adminToken));
    expect(stock.body.items[0].quantity).toBe(100);

    const movements = await request(app)
      .get(`/api/movements?product=${productId}`)
      .set(bearer(adminToken));
    expect(movements.body.total).toBe(1);
    expect(movements.body.items[0].type).toBe('in');
    expect(movements.body.items[0].reference).toMatch(/^PO-\d{4}$/);

    const again = await request(app)
      .post(`/api/purchase-orders/${id}/receive`)
      .set(bearer(managerToken));
    expect(again.status).toBe(409);
  });

  it('refuses an impossible status change', async () => {
    const list = await request(app).get('/api/purchase-orders').set(bearer(managerToken));
    const id = list.body.items[0].id as string;

    const response = await request(app)
      .patch(`/api/purchase-orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'cancelled' });

    expect(response.status).toBe(409);
  });
});
