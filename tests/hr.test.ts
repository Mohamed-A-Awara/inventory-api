import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { bearer, createUser, seedBasics, signIn, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let hrToken: string;
let cashierToken: string;
let departmentId: string;
let secondDepartmentId: string;
let employeeId: string;
let secondEmployeeId: string;
let shiftId: string;

beforeAll(async () => {
  app = await startTestApp();
  const seeded = await seedBasics(app);
  adminToken = seeded.adminToken;

  await createUser('hr@example.com', 'hr');
  await createUser('cashier@example.com', 'cashier');
  hrToken = await signIn(app, 'hr@example.com');
  cashierToken = await signIn(app, 'cashier@example.com');

  const department = await request(app)
    .post('/api/departments')
    .set(bearer(hrToken))
    .send({ name: 'Warehouse', nameAr: 'المخزن' });
  departmentId = department.body.id as string;

  const second = await request(app)
    .post('/api/departments')
    .set(bearer(hrToken))
    .send({ name: 'Sales' });
  secondDepartmentId = second.body.id as string;

  const shift = await request(app)
    .post('/api/shifts')
    .set(bearer(hrToken))
    .send({ name: 'Morning', startTime: '09:00', endTime: '17:00', graceMinutes: 10 });
  shiftId = shift.body.id as string;

  const employee = await request(app)
    .post('/api/employees')
    .set(bearer(hrToken))
    .send({
      name: 'Sara Sample',
      nameAr: 'سارة',
      jobTitle: 'Storekeeper',
      department: departmentId,
      hireDate: '2026-01-15',
    });
  employeeId = employee.body.id as string;

  const secondEmployee = await request(app)
    .post('/api/employees')
    .set(bearer(hrToken))
    .send({
      name: 'Omar Sample',
      jobTitle: 'Salesperson',
      department: secondDepartmentId,
      hireDate: '2026-03-01',
    });
  secondEmployeeId = secondEmployee.body.id as string;
});

afterAll(async () => {
  await stopTestApp();
});

describe('departments', () => {
  it('creates a department and refuses a duplicate name', async () => {
    expect(departmentId).toBeTruthy();
    const duplicate = await request(app)
      .post('/api/departments')
      .set(bearer(hrToken))
      .send({ name: 'Warehouse' });
    expect(duplicate.status).toBe(409);
  });

  it('lets a cashier read but not write', async () => {
    const list = await request(app).get('/api/departments').set(bearer(cashierToken));
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThanOrEqual(2);

    const create = await request(app)
      .post('/api/departments')
      .set(bearer(cashierToken))
      .send({ name: 'Front desk' });
    expect(create.status).toBe(403);
  });

  it('refuses to delete a department that still has people', async () => {
    const response = await request(app)
      .delete(`/api/departments/${departmentId}`)
      .set(bearer(adminToken));
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/still has/i);
  });
});

describe('employees', () => {
  it('numbers employees in order and links the department', async () => {
    const response = await request(app)
      .get(`/api/employees/${employeeId}`)
      .set(bearer(cashierToken));
    expect(response.status).toBe(200);
    expect(response.body.code).toMatch(/^EMP-\d{4}$/);
    expect(response.body.department.name).toBe('Warehouse');
    expect(response.body.status).toBe('active');
  });

  it('filters by department', async () => {
    const response = await request(app)
      .get('/api/employees')
      .query({ department: secondDepartmentId })
      .set(bearer(hrToken));
    expect(response.body.total).toBe(1);
    expect(response.body.items[0].name).toBe('Omar Sample');
  });

  it('refuses a department that does not exist', async () => {
    const response = await request(app)
      .post('/api/employees')
      .set(bearer(hrToken))
      .send({
        name: 'Ghost Sample',
        jobTitle: 'Nobody',
        department: '0123456789abcdef01234567',
        hireDate: '2026-05-01',
      });
    expect(response.status).toBe(422);
  });

  it('keeps an employee with history and lets you terminate them instead', async () => {
    await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(hrToken))
      .send({ employee: secondEmployeeId, at: '2026-11-05T09:00:00' });

    const blocked = await request(app)
      .delete(`/api/employees/${secondEmployeeId}`)
      .set(bearer(adminToken));
    expect(blocked.status).toBe(409);

    const terminated = await request(app)
      .patch(`/api/employees/${secondEmployeeId}`)
      .set(bearer(hrToken))
      .send({ status: 'terminated' });
    expect(terminated.status).toBe(200);
    expect(terminated.body.status).toBe('terminated');

    const checkIn = await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(hrToken))
      .send({ employee: secondEmployeeId, at: '2026-11-06T09:00:00' });
    expect(checkIn.status).toBe(409);
  });
});

describe('attendance', () => {
  it('records a check-in on time', async () => {
    const response = await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(hrToken))
      .send({ employee: employeeId, shift: shiftId, at: '2026-11-02T09:05:00' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('present');
    expect(response.body.lateMinutes).toBe(0);
    expect(response.body.day).toBe('2026-11-02');
  });

  it('counts lateness past the grace period', async () => {
    const response = await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(hrToken))
      .send({ employee: employeeId, shift: shiftId, at: '2026-11-03T09:30:00' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('late');
    expect(response.body.lateMinutes).toBe(20);
  });

  it('refuses a second check-in on the same day', async () => {
    const response = await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(hrToken))
      .send({ employee: employeeId, shift: shiftId, at: '2026-11-03T10:00:00' });
    expect(response.status).toBe(409);
  });

  it('computes worked minutes on check-out', async () => {
    const response = await request(app)
      .post('/api/attendance/check-out')
      .set(bearer(hrToken))
      .send({ employee: employeeId, at: '2026-11-03T17:00:00' });

    expect(response.status).toBe(200);
    expect(response.body.workedMinutes).toBe(450);

    const again = await request(app)
      .post('/api/attendance/check-out')
      .set(bearer(hrToken))
      .send({ employee: employeeId, at: '2026-11-03T18:00:00' });
    expect(again.status).toBe(409);
  });

  it('refuses a check-out with no check-in', async () => {
    const response = await request(app)
      .post('/api/attendance/check-out')
      .set(bearer(hrToken))
      .send({ employee: employeeId, at: '2026-11-04T17:00:00' });
    expect(response.status).toBe(404);
  });

  it('marks a day absent and will not overwrite a real check-in', async () => {
    const absent = await request(app)
      .post('/api/attendance/mark')
      .set(bearer(hrToken))
      .send({ employee: employeeId, day: '2026-11-04', status: 'absent', note: 'No show' });
    expect(absent.status).toBe(201);
    expect(absent.body.status).toBe('absent');

    const overwrite = await request(app)
      .post('/api/attendance/mark')
      .set(bearer(hrToken))
      .send({ employee: employeeId, day: '2026-11-02', status: 'absent' });
    expect(overwrite.status).toBe(409);
  });

  it('summarises a month per employee', async () => {
    const response = await request(app)
      .get('/api/attendance/summary')
      .query({ from: '2026-11-01', to: '2026-11-30' })
      .set(bearer(hrToken));

    expect(response.status).toBe(200);
    const rows = response.body.items as {
      employee: { id: string };
      present: number;
      late: number;
      absent: number;
      workedMinutes: number;
    }[];
    const row = rows.find((item) => item.employee.id === employeeId);
    expect(row).toBeDefined();
    expect(row?.present).toBe(1);
    expect(row?.late).toBe(1);
    expect(row?.absent).toBe(1);
    expect(row?.workedMinutes).toBe(450);
  });

  it('keeps a cashier from clocking other people in', async () => {
    const response = await request(app)
      .post('/api/attendance/check-in')
      .set(bearer(cashierToken))
      .send({ employee: employeeId, at: '2026-11-09T09:00:00' });
    expect(response.status).toBe(403);
  });
});

describe('leave requests', () => {
  let leaveId: string;

  it('creates a request and counts the days', async () => {
    const response = await request(app)
      .post('/api/leaves')
      .set(bearer(hrToken))
      .send({ employee: employeeId, type: 'annual', from: '2026-11-10', to: '2026-11-12' });

    expect(response.status).toBe(201);
    expect(response.body.days).toBe(3);
    expect(response.body.status).toBe('pending');
    leaveId = response.body.id as string;
  });

  it('refuses overlapping dates', async () => {
    const response = await request(app)
      .post('/api/leaves')
      .set(bearer(hrToken))
      .send({ employee: employeeId, type: 'sick', from: '2026-11-12', to: '2026-11-13' });
    expect(response.status).toBe(409);
  });

  it('refuses a range that ends before it starts', async () => {
    const response = await request(app)
      .post('/api/leaves')
      .set(bearer(hrToken))
      .send({ employee: employeeId, type: 'annual', from: '2026-12-05', to: '2026-12-01' });
    expect(response.status).toBe(422);
  });

  it('marks the approved days as leave on the attendance sheet', async () => {
    const approved = await request(app)
      .patch(`/api/leaves/${leaveId}`)
      .set(bearer(adminToken))
      .send({ status: 'approved', note: 'Approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');

    const sheet = await request(app)
      .get('/api/attendance')
      .query({ employee: employeeId, from: '2026-11-10', to: '2026-11-12' })
      .set(bearer(hrToken));
    expect(sheet.body.total).toBe(3);
    expect(
      (sheet.body.items as { status: string }[]).every((item) => item.status === 'leave'),
    ).toBe(true);
  });

  it('will not decide the same request twice', async () => {
    const response = await request(app)
      .patch(`/api/leaves/${leaveId}`)
      .set(bearer(adminToken))
      .send({ status: 'rejected' });
    expect(response.status).toBe(409);
  });

  it('keeps a cashier from approving leave', async () => {
    const response = await request(app)
      .patch(`/api/leaves/${leaveId}`)
      .set(bearer(cashierToken))
      .send({ status: 'approved' });
    expect(response.status).toBe(403);
  });
});
