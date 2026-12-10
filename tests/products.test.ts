import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let managerToken: string;
let cashierToken: string;
let categoryId: string;
let warehouseId: string;
let supplierId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  categoryId = String(seeded.category._id);
  warehouseId = String(seeded.warehouse._id);
  supplierId = String(seeded.supplier._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');
});

afterAll(async () => {
  await stopTestApp();
});

const validProduct = {
  sku: 'BEV-001',
  name: 'Cola 330ml',
  nameAr: 'كولا ٣٣٠ مل',
  unit: 'piece',
  costPrice: 8,
  salePrice: 12,
  reorderLevel: 10,
};

describe('products', () => {
  it('creates a product as a manager', async () => {
    const response = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({ ...validProduct, category: categoryId, supplier: supplierId });

    expect(response.status).toBe(201);
    expect(response.body.sku).toBe('BEV-001');
    expect(response.body.category.name).toBe('Beverages');
    expect(response.body.totalQuantity).toBe(0);
  });

  it('rejects a duplicate SKU', async () => {
    const response = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({ ...validProduct, category: categoryId });

    expect(response.status).toBe(409);
  });

  it('rejects an unknown category and a negative price', async () => {
    const badCategory = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({ ...validProduct, sku: 'BEV-002', category: '64b7f7f7f7f7f7f7f7f7f7f7' });
    expect(badCategory.status).toBe(422);

    const badPrice = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({ ...validProduct, sku: 'BEV-003', category: categoryId, costPrice: -1 });
    expect(badPrice.status).toBe(422);
  });

  it('keeps cashiers read-only', async () => {
    const attempt = await request(app)
      .post('/api/products')
      .set(bearer(cashierToken))
      .send({ ...validProduct, sku: 'BEV-004', category: categoryId });
    expect(attempt.status).toBe(403);

    const list = await request(app).get('/api/products').set(bearer(cashierToken));
    expect(list.status).toBe(200);
  });

  it('searches by name, SKU and Arabic name', async () => {
    const byName = await request(app).get('/api/products?search=cola').set(bearer(adminToken));
    expect(byName.body.total).toBe(1);

    const bySku = await request(app).get('/api/products?search=BEV-001').set(bearer(adminToken));
    expect(bySku.body.total).toBe(1);

    const byArabic = await request(app).get('/api/products?search=كولا').set(bearer(adminToken));
    expect(byArabic.body.total).toBe(1);

    const none = await request(app).get('/api/products?search=nothing-here').set(bearer(adminToken));
    expect(none.body.total).toBe(0);
  });

  it('updates a product', async () => {
    const list = await request(app).get('/api/products?search=BEV-001').set(bearer(adminToken));
    const id = list.body.items[0].id as string;

    const response = await request(app)
      .patch(`/api/products/${id}`)
      .set(bearer(managerToken))
      .send({ salePrice: 14, reorderLevel: 20 });

    expect(response.status).toBe(200);
    expect(response.body.salePrice).toBe(14);
    expect(response.body.reorderLevel).toBe(20);
  });

  it('shows per-warehouse stock on the product detail', async () => {
    const list = await request(app).get('/api/products?search=BEV-001').set(bearer(adminToken));
    const id = list.body.items[0].id as string;

    await request(app)
      .post('/api/movements')
      .set(bearer(managerToken))
      .send({ type: 'in', product: id, warehouse: warehouseId, quantity: 40 })
      .expect(201);

    const detail = await request(app).get(`/api/products/${id}`).set(bearer(adminToken));
    expect(detail.status).toBe(200);
    expect(detail.body.totalQuantity).toBe(40);
    expect(detail.body.stock[0].quantity).toBe(40);
    expect(detail.body.stock[0].warehouse.code).toBe('MAIN');
  });

  it('refuses to delete a product that has stock history', async () => {
    const list = await request(app).get('/api/products?search=BEV-001').set(bearer(adminToken));
    const id = list.body.items[0].id as string;

    const response = await request(app).delete(`/api/products/${id}`).set(bearer(adminToken));
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/deactivate/i);
  });

  it('deletes a product with no history', async () => {
    const created = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({ ...validProduct, sku: 'BEV-009', name: 'Unused', category: categoryId });
    expect(created.status).toBe(201);

    const deleted = await request(app)
      .delete(`/api/products/${created.body.id}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(204);
  });

  it('rejects an invalid id', async () => {
    const response = await request(app).get('/api/products/not-an-id').set(bearer(adminToken));
    expect(response.status).toBe(422);
  });
});
