# Deploying the API

The API is a normal long-running Node process, so it needs a host that keeps a
process alive (Render, Railway, Fly, a VPS, Docker anywhere). Serverless hosts
work too as long as they can reach MongoDB, but the connection has to be reused
between invocations.

## 1. A database

Create a free MongoDB Atlas cluster, then a database user and a network rule for
the host you deploy to. Copy the connection string:

```
mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/inventory?retryWrites=true&w=majority
```

## 2. Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` |
| `MONGO_URI` | yes | the Atlas string above |
| `JWT_ACCESS_SECRET` | yes | long random string, different from the refresh secret |
| `JWT_REFRESH_SECRET` | yes | long random string |
| `PORT` | no | defaults to 5000 |
| `CORS_ORIGIN` | no | comma-separated front-end origins; empty allows any |

Generate the secrets locally, for example:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 3. First run

```bash
npm ci && npm run build && npm start
```

Then create the first admin once (it refuses to run again afterwards):

```bash
curl -X POST https://YOUR-API/api/auth/bootstrap-admin \
  -H 'Content-Type: application/json' \
  -d '{"name":"Admin","email":"you@example.com","password":"a-long-password"}'
```

## 4. Docker

```bash
docker build -t inventory-api .
docker run -p 5000:5000 --env-file .env inventory-api
```

## Health check

`GET /health` answers `{ "status": "ok", "uptime": ... }` and is what the host
should poll.
