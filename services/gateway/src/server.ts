import { createRedis } from '@nextshop/platform/redis';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const redis = await createRedis(config.redisUrl);
const app = await buildApp({ config, redis });
await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await redis.close().catch(() => {});
    process.exit(0);
  });
}
