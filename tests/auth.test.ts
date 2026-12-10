import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createUser, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await stopTestApp();
});

describe('bootstrap admin', () => {
  it('creates the first admin and returns tokens', async () => {
    const response = await request(app).post('/api/auth/bootstrap-admin').send({
      name: 'Admin One',
      email: 'admin@example.com',
      password: 'password123',
    });

    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe('admin');
    expect(response.body.accessToken).toBeTruthy();
    expect(response.body.refreshToken).toBeTruthy();
  });

  it('refuses a second bootstrap once an admin exists', async () => {
    const response = await request(app).post('/api/auth/bootstrap-admin').send({
      name: 'Admin Two',
      email: 'admin2@example.com',
      password: 'password123',
    });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/admin already exists/i);
  });

  it('rejects a password shorter than eight characters', async () => {
    const response = await request(app).post('/api/auth/bootstrap-admin').send({
      name: 'Short Pass',
      email: 'short@example.com',
      password: 'short',
    });

    expect(response.status).toBe(422);
  });
});

describe('login and session', () => {
  it('signs in with the right password and rejects the wrong one', async () => {
    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'password123' });
    expect(ok.status).toBe(200);

    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'wrong-password' });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toMatch(/invalid email or password/i);
  });

  it('returns the profile for a valid token and refuses a missing one', async () => {
    const token = await signIn(app, 'admin@example.com');

    const me = await request(app).get('/api/auth/me').set(bearer(token));
    expect(me.status).toBe(200);
    expect(me.body.email).toBe('admin@example.com');

    const anonymous = await request(app).get('/api/auth/me');
    expect(anonymous.status).toBe(401);
  });

  it('rotates a refresh token and kills the session on logout', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'password123' });

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();

    // The old refresh token was replaced, so replaying it must fail.
    const replay = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(replay.status).toBe(401);

    await request(app)
      .post('/api/auth/logout')
      .set(bearer(refreshed.body.accessToken))
      .expect(204);

    const afterLogout = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(afterLogout.status).toBe(401);
  });

  it('refuses a deactivated account', async () => {
    await createUser('gone@example.com', 'cashier');
    const { UserModel } = await import('../src/models/User');
    await UserModel.updateOne({ email: 'gone@example.com' }, { active: false });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'gone@example.com', password: 'password123' });

    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/deactivated/i);
  });
});

describe('changing your own password', () => {
  it('needs the current password and then swaps it', async () => {
    await createUser('change@example.com', 'manager');
    const token = await signIn(app, 'change@example.com');

    const wrong = await request(app)
      .patch('/api/auth/me/password')
      .set(bearer(token))
      .send({ currentPassword: 'not-it', newPassword: 'brand-new-pass' });
    expect(wrong.status).toBe(400);

    const ok = await request(app)
      .patch('/api/auth/me/password')
      .set(bearer(token))
      .send({ currentPassword: 'password123', newPassword: 'brand-new-pass' });
    expect(ok.status).toBe(204);

    const oldPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'change@example.com', password: 'password123' });
    expect(oldPassword.status).toBe(401);

    const newPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'change@example.com', password: 'brand-new-pass' });
    expect(newPassword.status).toBe(200);
  });
});
