import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;

beforeAll(async () => {
  app = await startTestApp();
  ({ adminToken } = await seedBasics(app));
});

afterAll(async () => {
  await stopTestApp();
});

describe('account management', () => {
  it('lets an admin create a manager and a cashier', async () => {
    const manager = await request(app)
      .post('/api/users')
      .set(bearer(adminToken))
      .send({ name: 'Mona Manager', email: 'mona@example.com', password: 'password123', role: 'manager' });
    expect(manager.status).toBe(201);
    expect(manager.body.role).toBe('manager');

    const cashier = await request(app)
      .post('/api/users')
      .set(bearer(adminToken))
      .send({ name: 'Karim Cashier', email: 'karim@example.com', password: 'password123', role: 'cashier' });
    expect(cashier.status).toBe(201);
    expect(cashier.body.role).toBe('cashier');
  });

  it('refuses a duplicate email', async () => {
    const response = await request(app)
      .post('/api/users')
      .set(bearer(adminToken))
      .send({ name: 'Mona Again', email: 'mona@example.com', password: 'password123', role: 'manager' });
    expect(response.status).toBe(409);
  });

  it('keeps users out of account management', async () => {
    const managerToken = await signIn(app, 'mona@example.com');
    const asManager = await request(app).get('/api/users').set(bearer(managerToken));
    expect(asManager.status).toBe(403);

    const cashierToken = await signIn(app, 'karim@example.com');
    const asCashier = await request(app).get('/api/users').set(bearer(cashierToken));
    expect(asCashier.status).toBe(403);
  });

  it('lists users with a role filter', async () => {
    const response = await request(app)
      .get('/api/users?role=cashier')
      .set(bearer(adminToken));

    expect(response.status).toBe(200);
    expect(response.body.items.every((user: { role: string }) => user.role === 'cashier')).toBe(true);
    expect(response.body.total).toBeGreaterThanOrEqual(1);
  });

  it('deactivates an account, which then cannot sign in', async () => {
    await createUser('temp@example.com', 'cashier');
    const { UserModel } = await import('../src/models/User');
    const user = await UserModel.findOne({ email: 'temp@example.com' });

    const response = await request(app)
      .patch(`/api/users/${user?.id}`)
      .set(bearer(adminToken))
      .send({ active: false });
    expect(response.status).toBe(200);
    expect(response.body.active).toBe(false);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'temp@example.com', password: 'password123' });
    expect(login.status).toBe(403);
  });

  it('refuses to demote the last active admin', async () => {
    const { UserModel } = await import('../src/models/User');
    const admin = await UserModel.findOne({ email: 'admin@example.com' });

    const response = await request(app)
      .patch(`/api/users/${admin?.id}`)
      .set(bearer(adminToken))
      .send({ role: 'manager' });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/last active admin/i);
  });

  it('lets an admin reset a password', async () => {
    const { UserModel } = await import('../src/models/User');
    const cashier = await UserModel.findOne({ email: 'karim@example.com' });

    const reset = await request(app)
      .post(`/api/users/${cashier?.id}/password`)
      .set(bearer(adminToken))
      .send({ password: 'another-pass-1' });
    expect(reset.status).toBe(204);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'karim@example.com', password: 'another-pass-1' });
    expect(login.status).toBe(200);
  });
});
