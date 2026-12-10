# inventory-api

REST API for a small warehouse and stock management system: products, categories,
suppliers, warehouses, stock levels, an append-only movement ledger, purchase
orders, reports and three roles.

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
- **Roles**: `admin`, `manager`, `cashier` (see the matrix below).

## Roles

| Action | admin | manager | cashier |
| --- | --- | --- | --- |
| Read products, stock, movements, dashboard, low stock | yes | yes | yes |
| Create/update products, categories, suppliers, warehouses | yes | yes | no |
| Delete products, categories, suppliers, warehouses | yes | no | no |
| Record `in` / `out` movements | yes | yes | yes |
| Record an `adjustment` | yes | yes | no |
| Purchase orders (create, order, receive) | yes | yes | no |
| Stock value and movement reports | yes | yes | no |
| Manage user accounts | yes | no | no |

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
three weeks of movements and two purchase orders, then prints the three demo
logins. It refuses to run against `NODE_ENV=production` unless `SEED_FORCE=true`.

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

44 tests cover the auth flows (bootstrap, rotation, logout, password change),
the role matrix, product validation, movement rules (including two cashiers
selling the last unit), purchase order transitions and the report totals.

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

## Deploy

See [DEPLOY.md](DEPLOY.md).
