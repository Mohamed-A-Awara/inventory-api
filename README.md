# inventory-api

REST API for a warehouse and stock management system: products, categories,
suppliers, warehouses, stock levels, an append-only movement ledger, purchase
orders, reports, employees and HR (departments, shifts, attendance, leave),
custody of company items, and four roles.

Node, Express, TypeScript, MongoDB (Mongoose), zod validation, JWT auth, vitest
with supertest against an in-memory MongoDB.

## What it does

- **Products** with SKU, unit, cost and sale price, reorder level and an Arabic name.
- **Categories, suppliers and warehouses** as the reference data around them.
- **Stock levels** per product per warehouse, kept in their own collection so the
  same product can never be counted twice in one place.
- **Movements**: `in`, `out` and `adjustment`, with the resulting quantity, the
  user who did it and an optional reference (invoice, delivery note, PO code).
  The ledger is append-only: there is no route to edit or delete a line.
- **Purchase orders** to suppliers with draft → ordered → received, and receiving
  is what actually puts stock in, one `in` movement per line.
- **Reports**: dashboard totals, stock value by category or warehouse, movement
  history grouped by day, and the low-stock list.
- **Employees and HR**: employee records with a generated code, departments with a
  manager, shifts with a grace period, one attendance row per person per day
  (check-in, check-out, late minutes, worked minutes), and leave requests that
  fill the attendance sheet when approved.
- **Custody**: stock handed to a person is a real `out` movement plus a custody
  record. Returns go back into stock; a shortage is written off against the person
  holding it, and every step is kept in a per-record history.
- **Transfers**: stock moving between warehouses. A draft touches nothing, sending
  takes the units out of the source warehouse (they are on the road), and receiving
  puts them into the destination. Each step records who did it and when.
- **Stock counts**: a count starts as a snapshot of what the system believes for one
  warehouse. You type what you actually counted, and closing the sheet writes one
  `adjustment` per line that does not match, so the ledger explains every difference.
- **Supplier returns**: goods going back (wrong item, short shelf life, damaged on
  arrival). Completing one takes the units out of stock and keeps the value the
  supplier owes back.
- **Write-offs**: damaged, expired, lost or other. The units leave stock and their
  cost is recorded as a loss, so the stock value stays honest.
- **Expenses**: rent, wages, bills, transport, maintenance, supplies. Stock purchases
  are already in the movement ledger, so they are not repeated here.
- **Money reports**: margin per product, cost of goods sold, expenses, net profit,
  what was bought, and one row per department (people, attendance, custody held,
  expenses).
- **Barcodes**: a unique barcode per product and a lookup by barcode for the counter.
- **Permissions**: ten named abilities with role defaults, plus per-person extras, so
  "let Sara adjust stock too" is a small decision instead of a new role.
- **Self-service**: a person whose login is linked to an employee record can clock
  themselves in and out and ask for leave without an HR screen.
- **Roles**: `admin`, `manager`, `hr`, `accountant`, `warehouse`, `cashier`.

## Roles and permissions

A role is the everyday shortcut; a permission is the actual ability. Every role
starts with a set of permissions, and a person can be given one extra ability
without changing their whole role.

| Permission | admin | manager | hr | accountant | warehouse | cashier |
| --- | --- | --- | --- | --- | --- | --- |
| `stock.adjust` (record an adjustment) | yes | yes | no | no | yes | no |
| `stock.transfer` (send and receive transfers) | yes | yes | no | no | yes | no |
| `stock.count` (open, fill and close a count) | yes | yes | no | no | yes | no |
| `stock.writeoff` (damaged, expired, lost) | yes | yes | no | no | yes | no |
| `purchase.manage` (buying, suppliers, returns) | yes | yes | no | no | no | no |
| `custody.manage` (hand over, return, shortage) | yes | yes | no | no | yes | no |
| `finance.expenses` (record expenses) | yes | yes | no | yes | no | no |
| `finance.reports` (stock value, margin, profit) | yes | yes | no | yes | no | no |
| `people.manage` (employees, shifts, attendance, leave) | yes | yes | yes | no | no | no |
| `user.manage` (logins and roles) | yes | no | no | no | no | no |

Reading products, stock, movements and the dashboard is open to every signed-in
account, and recording an `in` or `out` movement is open to everyone as before.
Deleting a product, category, supplier or warehouse is admin only.

Everyone can also read their own attendance and their own leave, and clock
themselves in and out, once an admin links their login to an employee record.

## Getting started

```bash
cp .env.example .env      # then set the two JWT secrets
npm install
npm run dev               # http://localhost:5000
```

The first admin is created once, while the database has no admin at all:

```bash
curl -X POST http://localhost:5000/api/auth/bootstrap-admin \
  -H 'Content-Type: application/json' \
  -d '{"name":"Admin","email":"admin@example.com","password":"change-me-123"}'
```

Every other account is created by that admin through `POST /api/users`, so there
is no public sign-up route to leave open.

### Demo data

```bash
npm run seed
```

Fills a local database with sample categories, suppliers, warehouses, products,
three weeks of movements, two purchase orders, four departments with four
employees, ten working days of attendance, two leave requests and two custody
records, then prints the four demo logins. It refuses to run against `NODE_ENV=production` unless `SEED_FORCE=true`.

### With Docker

```bash
docker compose up --build
```

Brings up MongoDB and the API on port 5000.

## Tests

```bash
npm test          # vitest, one in-memory MongoDB per suite
npm run typecheck
```

110 tests cover the auth flows (bootstrap, rotation, logout, password change),
the role matrix and the permission checks, product validation and barcode
uniqueness, movement rules (including two cashiers selling the last unit),
purchase order transitions, the report totals, employee and department guards,
attendance (late minutes, double check-in, worked minutes, monthly summary),
leave overlaps and approval, the custody life cycle (issue, partial return,
shortage, close, balances), transfers (draft, send, receive, cancel, same-warehouse
guard), stock counts (expected snapshot, differences, closing writes adjustments),
supplier returns, write-offs and their value, expenses and their summary, the
margin/profit/purchase/department reports, and employee self-service.

## Layout

```
src/
  app.ts                 express app, mounted routers, error handling
  server.ts              process entry: connect to Mongo, listen
  config/                env parsing, database connection
  middleware/            auth (requireAuth, requireRole), error handler
  models/                mongoose schemas
  modules/
    auth/                bootstrap-admin, login, refresh, logout, me, password
    users/               admin-only account management
    categories/          CRUD + "still in use" guard
    suppliers/           CRUD + "still in use" guard
    warehouses/          CRUD + "still holds stock" guard
    products/            CRUD, search, per-warehouse stock on detail
    stock/               stock levels per product and warehouse
    movements/           the ledger: record and list
    purchase-orders/     create, order, receive
    reports/             dashboard, stock value, movement series, low stock
    departments/         CRUD + "still has people" guard
    employees/           CRUD with generated codes + "has history" guard
    shifts/              shift times and grace period
    attendance/          check-in, check-out, marking a day, monthly summary
    leaves/              requests, overlap guard, approve/reject
    custody/             issue, return, write-off, balances, history
tests/                   one suite per area, supertest against the real app
```

## API

All routes are under `/api` and need `Authorization: Bearer <access token>`
except `bootstrap-admin`, `login` and `refresh`.

| Method | Path | Who |
| --- | --- | --- |
| POST | `/auth/bootstrap-admin` | anyone, only while no admin exists |
| POST | `/auth/login`, `/auth/refresh` | anyone |
| POST | `/auth/logout`, GET `/auth/me`, PATCH `/auth/me/password` | signed in |
| GET/POST | `/users`, PATCH `/users/:id`, POST `/users/:id/password` | admin |
| GET/POST/PATCH/DELETE | `/categories`, `/suppliers`, `/warehouses` | see matrix |
| GET | `/products`, `/products/:id` | all roles |
| POST/PATCH/DELETE | `/products`, `/products/:id` | manager, admin |
| GET | `/stock?warehouse=&search=&low=true` | all roles |
| GET/POST | `/movements` | all roles (adjustment: manager, admin) |
| GET/POST/PATCH | `/purchase-orders`, `/purchase-orders/:id/status` | manager, admin |
| POST | `/purchase-orders/:id/receive` | manager, admin |
| GET | `/reports/overview`, `/reports/low-stock` | all roles |
| GET | `/reports/stock-value`, `/reports/movements` | manager, admin |
| GET | `/departments`, `/employees`, `/shifts`, `/attendance`, `/leaves` | all roles |
| POST/PATCH | `/departments`, `/employees`, `/shifts` | hr, manager, admin |
| DELETE | `/departments/:id`, `/employees/:id`, `/shifts/:id` | admin |
| POST | `/attendance/check-in`, `/attendance/check-out`, `/attendance/mark` | hr, manager, admin |
| GET | `/attendance/summary?from=&to=&department=` | all roles |
| POST | `/leaves`, PATCH `/leaves/:id` (approve or reject), DELETE `/leaves/:id` | hr, manager, admin |
| GET | `/custody`, `/custody/balances`, `/custody/:id/history` | all roles |
| POST | `/custody`, `/custody/:id/return`, `/custody/:id/loss` | manager, admin |

List routes take `page` and `limit` and answer `{ items, total, page, limit }`.

## Notes on the design

- **Stock is a document, not a sum.** `StockLevel` holds one row per product per
  warehouse with a unique compound index, and movements update it with a single
  atomic write. Taking stock out is a conditional update
  (`quantity: { $gte: requested }`), so two cashiers selling the last unit at the
  same moment cannot both succeed; the second gets a 409 with the real availability.
- **The ledger is the history.** Movements are never updated or deleted, and each
  line stores the quantity after the movement, so a stock card can be rebuilt
  without joining anything.
- **Receiving a purchase order is the only side effect of buying.** Draft and
  ordered orders change nothing in stock until they arrive.
- **Refresh tokens are stored as a SHA-256 digest and compared in constant time.**
  Changing your own password requires the current one and drops every other session.
- **Attendance days are plain `yyyy-mm-dd` strings, not dates.** One unique index
  on `employee + day` means "one row per person per day" without a timezone
  decision about whether a 23:50 check-out belongs to today or tomorrow.
- **Lateness is measured against the shift, not the clock.** A check-in is late by
  the minutes past `startTime + graceMinutes`; with no shift the day is simply
  present. Approving leave fills the attendance sheet, but a day the person
  actually clocked in on is never overwritten by paperwork.
- **Custody is stock plus accountability.** Issuing takes the units out of stock in
  the same transaction-like flow that creates the custody record (and puts them
  back if the record cannot be written). A return is an `in` movement; a shortage
  changes nothing in stock because those units already left, it only records who
  is answerable for them.

## Deploy

See [DEPLOY.md](DEPLOY.md).
