import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';

/**
 * The front end runs on a different origin in every environment, so the list
 * of allowed origins is configuration. Empty means "any origin", which is what
 * local development and the tests want.
 */
const corsOrigin = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT ?? 5000),
  mongoUri: isProduction
    ? required('MONGO_URI')
    : (process.env.MONGO_URI ?? 'mongodb://localhost:27017/inventory'),
  corsOrigin,
  jwt: {
    accessSecret: isProduction
      ? required('JWT_ACCESS_SECRET')
      : (process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret'),
    refreshSecret: isProduction
      ? required('JWT_REFRESH_SECRET')
      : (process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret'),
    accessTtl: process.env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTtl: process.env.REFRESH_TOKEN_TTL ?? '7d',
  },
};
