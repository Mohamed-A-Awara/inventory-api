import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { StockLevelModel } from '../src/models/StockLevel';
import { StockMovementModel } from '../src/models/StockMovement';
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
let mainWarehouse: string;
let branchWarehouse: string;
let productId: string;
let secondProductId: string;

async function level(product: string, warehouse: string): Promise<number> {
  const row = await StockLevelModel.findOne({ product, warehouse });
  return row?.quantity ?? 0;
}

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;
  mainWarehouse = String(seeded.warehouse._id);

  await createUser('manager@example.com', 'manager');
  await createUser('cashier@example.com', 'cashier');
  managerToken = await signIn(app, 'manager@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const branch = await request(app)
    .post('/api/warehouses')
    .set(bearer(adminToken))
    .send({ name: 'Branch Store', code: 'BR01' });
  branchWarehouse = branch.body.id as string;

  const first = await createProduct({ sku: 'ADV-001', name: 'Cement bag', costPrice: 60, salePrice: 80 });
  productId = String(first._id);
  const second = await createProduct({ sku: 'ADV-002', name: 'Steel bar', costPrice: 120, salePrice: 160 });
  secondProductId = String(second._id);

  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: productId, warehouse: mainWarehouse, quantity: 40, unitCost: 60 });
  await request(app)
    .post('/api/movements')
    .set(bearer(managerToken))
    .send({ type: 'in', product: secondProductId, warehouse: mainWarehouse, quantity: 10, unitCost: 120 });
});

afterAll(async () => {
  await stopTestApp();
});

describe('transfers between warehouses', () => {
  let transferId: string;

  it('creates a draft that touches no stock', async () => {
    const response = await request(app)
      .post('/api/transfers')
      .set(bearer(managerToken))
      .send({
        from: mainWarehouse,
        to: branchWarehouse,
        lines: [{ product: productId, quantity: 12 }],
        note: 'Branch needs cement',
      });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.totalUnits).toBe(12);
    transferId = response.body.id as string;

    expect(await level(productId, mainWarehouse)).toBe(40);
    expect(await level(productId, branchWarehouse)).toBe(0);
  });

  it('takes the units out of the source when sent', async () => {
    const response = await request(app)
      .post(`/api/transfers/${transferId}/send`)
      .set(bearer(managerToken));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('sent');
    expect(await level(productId, mainWarehouse)).toBe(28);
    expect(await level(productId, branchWarehouse)).toBe(0);

    const again = await request(app)
      .post(`/api/transfers/${transferId}/send`)
      .set(bearer(managerToken));
    expect(again.status).toBe(409);
  });

  it('puts the units into the destination when received', async () => {
    const response = await request(app)
      .post(`/api/transfers/${transferId}/receive`)
      .set(bearer(managerToken));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('received');
    expect(await level(productId, mainWarehouse)).toBe(28);
    expect(await level(productId, branchWarehouse)).toBe(12);
  });

  it('refuses a transfer to the same warehouse', async () => {
    const response = await request(app)
      .post('/api/transfers')
      .set(bearer(managerToken))
      .send({ from: mainWarehouse, to: mainWarehouse, lines: [{ product: productId, quantity: 1 }] });
    expect(response.status).toBe(422);
  });

  it('refuses to send more than the source holds, leaving stock untouched', async () => {
    const created = await request(app)
      .post('/api/transfers')
      .set(bearer(managerToken))
      .send({
        from: branchWarehouse,
        to: mainWarehouse,
        lines: [
          { product: productId, quantity: 5 },
          { product: productId === secondProductId ? productId : secondProductId, quantity: 999 },
        ],
      });

    const response = await request(app)
      .post(`/api/transfers/${created.body.id}/send`)
      .set(bearer(managerToken));

    expect(response.status).toBe(409);
    // The first line was rolled back: nothing left the branch.
    expect(await level(productId, branchWarehouse)).toBe(12);
    expect(await level(secondProductId, mainWarehouse)).toBe(10);
  });

  it('returns the stock when a sent transfer is cancelled', async () => {
    const created = await request(app)
      .post('/api/transfers')
      .set(bearer(managerToken))
      .send({ from: mainWarehouse, to: branchWarehouse, lines: [{ product: productId, quantity: 4 }] });
    await request(app).post(`/api/transfers/${created.body.id}/send`).set(bearer(managerToken));
    expect(await level(productId, mainWarehouse)).toBe(24);

    const cancelled = await request(app)
      .post(`/api/transfers/${created.body.id}/cancel`)
      .set(bearer(managerToken));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(await level(productId, mainWarehouse)).toBe(28);
  });

  it('keeps a cashier from moving stock between warehouses', async () => {
    const response = await request(app)
      .post('/api/transfers')
      .set(bearer(cashierToken))
      .send({ from: mainWarehouse, to: branchWarehouse, lines: [{ product: productId, quantity: 1 }] });
    expect(response.status).toBe(403);
  });
});

describe('stock counts', () => {
  let countId: string;

  it('starts from what the system believes is on the shelf', async () => {
    const response = await request(app)
      .post('/api/stock-counts')
      .set(bearer(managerToken))
      .send({ warehouse: mainWarehouse, note: 'Month end' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.linesCount).toBe(2);
    countId = response.body.id as string;

    const line = (response.body.lines as { product: { id: string }; expectedQuantity: number }[]).find(
      (row) => row.product.id === productId,
    );
    expect(line?.expectedQuantity).toBe(28);
  });

  it('records the counted numbers and the difference', async () => {
    const response = await request(app)
      .patch(`/api/stock-counts/${countId}/lines`)
      .set(bearer(managerToken))
      .send({ lines: [{ product: productId, countedQuantity: 25 }] });

    expect(response.status).toBe(200);
    const line = (response.body.lines as { product: { id: string }; countedQuantity: number; difference: number }[]).find(
      (row) => row.product.id === productId,
    );
    expect(line?.countedQuantity).toBe(25);
    expect(line?.difference).toBe(-3);
  });

  it('refuses to close before anything is counted', async () => {
    const fresh = await request(app)
      .post('/api/stock-counts')
      .set(bearer(managerToken))
      .send({ warehouse: mainWarehouse });
    const response = await request(app)
      .post(`/api/stock-counts/${fresh.body.id}/close`)
      .set(bearer(managerToken));
    expect(response.status).toBe(409);
  });

  it('adjusts the stock to the counted quantity on close', async () => {
    const response = await request(app)
      .post(`/api/stock-counts/${countId}/close`)
      .set(bearer(managerToken));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('closed');
    expect(await level(productId, mainWarehouse)).toBe(25);

    const adjustment = await StockMovementModel.findOne({
      product: productId,
      warehouse: mainWarehouse,
      cause: 'count',
    });
    expect(adjustment?.type).toBe('adjustment');
    expect(adjustment?.quantity).toBe(25);

    const again = await request(app)
      .post(`/api/stock-counts/${countId}/close`)
      .set(bearer(managerToken));
    expect(again.status).toBe(409);
  });
});

describe('supplier returns', () => {
  let returnId: string;

  it('creates a draft with the value of what goes back', async () => {
    const response = await request(app)
      .post('/api/supplier-returns')
      .set(bearer(managerToken))
      .send({
        supplier: String((await request(app).get('/api/suppliers').set(bearer(managerToken))).body.items[0].id),
        warehouse: mainWarehouse,
        reason: 'Bags arrived torn',
        lines: [{ product: secondProductId, quantity: 2 }],
      });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.total).toBe(240);
    returnId = response.body.id as string;
    expect(await level(secondProductId, mainWarehouse)).toBe(10);
  });

  it('takes the goods out of stock when completed', async () => {
    const response = await request(app)
      .post(`/api/supplier-returns/${returnId}/complete`)
      .set(bearer(managerToken));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('completed');
    expect(await level(secondProductId, mainWarehouse)).toBe(8);

    const cancel = await request(app)
      .post(`/api/supplier-returns/${returnId}/cancel`)
      .set(bearer(managerToken));
    expect(cancel.status).toBe(409);
  });
});

describe('write-offs', () => {
  it('takes damaged units out of stock and records their value', async () => {
    const response = await request(app)
      .post('/api/write-offs')
      .set(bearer(managerToken))
      .send({
        warehouse: mainWarehouse,
        product: secondProductId,
        quantity: 1,
        kind: 'damaged',
        reason: 'Bent in the yard',
      });

    expect(response.status).toBe(201);
    expect(response.body.value).toBe(120);
    expect(response.body.code).toMatch(/^WO-\d{4}$/);
    expect(await level(secondProductId, mainWarehouse)).toBe(7);
  });

  it('refuses to write off more than the shelf holds', async () => {
    const response = await request(app)
      .post('/api/write-offs')
      .set(bearer(managerToken))
      .send({
        warehouse: mainWarehouse,
        product: secondProductId,
        quantity: 99,
        kind: 'lost',
        reason: 'Missing',
      });
    expect(response.status).toBe(409);
    expect(await level(secondProductId, mainWarehouse)).toBe(7);
  });

  it('summarises the cost by kind', async () => {
    const response = await request(app)
      .get('/api/write-offs/summary')
      .set(bearer(managerToken));
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(120);
    expect(response.body.rows[0].kind).toBe('damaged');
  });
});

describe('barcodes', () => {
  let barcodeProductId: string;

  it('stores a barcode and finds the product by it', async () => {
    const created = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({
        sku: 'BAR-001',
        name: 'Barcoded item',
        category: String((await request(app).get('/api/categories').set(bearer(managerToken))).body.items[0].id),
        costPrice: 10,
        salePrice: 15,
        barcode: '6221031000017',
      });

    expect(created.status).toBe(201);
    barcodeProductId = created.body.id as string;

    const found = await request(app)
      .get('/api/products/barcode/6221031000017')
      .set(bearer(cashierToken));
    expect(found.status).toBe(200);
    expect(found.body.id).toBe(barcodeProductId);
    expect(Array.isArray(found.body.stock)).toBe(true);
  });

  it('refuses a barcode that is already in use', async () => {
    const duplicate = await request(app)
      .post('/api/products')
      .set(bearer(managerToken))
      .send({
        sku: 'BAR-002',
        name: 'Second barcoded item',
        category: String((await request(app).get('/api/categories').set(bearer(managerToken))).body.items[0].id),
        costPrice: 10,
        salePrice: 15,
        barcode: '6221031000017',
      });
    expect(duplicate.status).toBe(409);
  });

  it('answers 404 for a barcode nobody has', async () => {
    const response = await request(app)
      .get('/api/products/barcode/0000000000000')
      .set(bearer(cashierToken));
    expect(response.status).toBe(404);
  });
});
