import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDb, migrate } from './db.ts';
import { createRedis } from './redis.ts';

const config = loadConfig();
const db = createDb(config.databaseUrl);
const redis = await createRedis(config.redisUrl);
const app = await buildApp({ config, db, redis });

await migrate(db, message => app.log.info(message));
await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await Promise.allSettled([db.end(), redis.close()]);
    process.exit(0);
  });
}
