import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createProduct, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let managerToken: string;
let cashierToken: string;
let warehouseId: string;
let categoryId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  warehouseId = String(seeded.warehouse._id);
  categoryId = String(seeded.category._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const cheap = await createProduct({ sku: 'REP-001', name: 'Cheap', costPrice: 5, reorderLevel: 10 });
  const pricey = await createProduct({ sku: 'REP-002', name: 'Pricey', costPrice: 100, reorderLevel: 2 });

  // Cheap is below its reorder level, pricey is comfortably above it.
  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: String(cheap._id), warehouse: warehouseId, quantity: 4 })
    .expect(201);

  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: String(pricey._id), warehouse: warehouseId, quantity: 10 })
    .expect(201);

  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'out', product: String(pricey._id), warehouse: warehouseId, quantity: 3 })
    .expect(201);
});

afterAll(async () => {
  await stopTestApp();
});

describe('reports', () => {
  it('summarises the whole business on the dashboard', async () => {
    const response = await request(app).get('/api/reports/overview').set(bearer(cashierToken));

    expect(response.status).toBe(200);
    expect(response.body.counts.products).toBe(2);
    expect(response.body.counts.warehouses).toBe(1);
    expect(response.body.stock.totalUnits).toBe(11);
    expect(response.body.stock.stockValue).toBe(5 * 4 + 100 * 7);
    expect(response.body.stock.lowStockCount).toBe(1);
    expect(response.body.today.in).toBe(2);
    expect(response.body.today.out).toBe(1);
    expect(response.body.recentMovements.length).toBe(3);
  });

  it('splits stock value by category and by warehouse', async () => {
    const byCategory = await request(app)
      .get('/api/reports/stock-value?groupBy=category')
      .set(bearer(managerToken));
    expect(byCategory.status).toBe(200);
    expect(byCategory.body.rows[0].name).toBe('Beverages');
    expect(byCategory.body.rows[0].value).toBe(720);

    const byWarehouse = await request(app)
      .get('/api/reports/stock-value?groupBy=warehouse')
      .set(bearer(adminToken));
    expect(byWarehouse.body.rows[0].name).toBe('Main Store');
    expect(byWarehouse.body.rows[0].units).toBe(11);
  });

  it('lists what needs reordering', async () => {
    const response = await request(app).get('/api/reports/low-stock').set(bearer(cashierToken));

    expect(response.status).toBe(200);
    expect(response.body.items.length).toBe(1);
    expect(response.body.items[0].name).toBe('Cheap');
    expect(response.body.items[0].quantity).toBe(4);
    expect(response.body.items[0].shortage).toBe(6);
  });

  it('groups movements by day', async () => {
    const response = await request(app)
      .get('/api/reports/movements')
      .set(bearer(managerToken));

    expect(response.status).toBe(200);
    expect(response.body.rows.length).toBe(1);
    expect(response.body.rows[0].in).toBe(14);
    expect(response.body.rows[0].out).toBe(3);
  });

  it('keeps money reports away from cashiers', async () => {
    const stockValue = await request(app)
      .get('/api/reports/stock-value')
      .set(bearer(cashierToken));
    expect(stockValue.status).toBe(403);

    const movements = await request(app)
      .get('/api/reports/movements')
      .set(bearer(cashierToken));
    expect(movements.status).toBe(403);
  });
});
