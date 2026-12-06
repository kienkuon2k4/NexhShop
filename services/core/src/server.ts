import { Broker, OutboxRelay } from '@nextshop/platform/messaging';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDb, migrate } from './db.ts';
import { createRedis } from './redis.ts';

const config = loadConfig();
const db = createDb(config.databaseUrl);
const redis = await createRedis(config.redisUrl);
const app = await buildApp({ config, db, redis });

await migrate(db, message => app.log.info(message));

// Đẩy sự kiện trong outbox (shop.approved...) lên RabbitMQ. Broker tắt thì sự kiện nằm chờ, gửi khi nối lại.
const broker = new Broker(config.rabbitmqUrl, app.log).start();
const relay = new OutboxRelay(db, broker, { log: app.log }).start();

await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await relay.close();
    await broker.close();
    await Promise.allSettled([db.end(), redis.close()]);
    process.exit(0);
  });
}
