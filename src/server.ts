import { createApp } from './app';
import { env } from './config/env';
import { connectDatabase } from './config/db';

async function main(): Promise<void> {
  await connectDatabase();
  const app = createApp();

  app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`Inventory API listening on http://localhost:${env.port}`);
  });
}

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start the API', error);
  process.exit(1);
});
