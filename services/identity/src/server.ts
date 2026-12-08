// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { Broker, EventConsumer } from '@nextshop/platform/messaging';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { createRedis } from '@nextshop/platform/redis';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './data/db.ts';
import { eventHandlers } from './http/internal.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
// Tạo database riêng của identity nếu chưa có (cần quyền CREATEDB; không có quyền thì database phải được tạo sẵn).
await ensureDatabase(config.databaseUrl).catch(error => console.warn('Không tự tạo được database identity:', error.message));
const db = createDb(config.databaseUrl);
// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => console.log(message));
const redis = await createRedis(config.redisUrl);
const app = await buildApp({ config, db, redis });

// RabbitMQ chưa sẵn sàng thì service vẫn chạy; consumer tự nối lại và nhận tiếp sự kiện đang chờ.
const broker = new Broker(config.rabbitmqUrl, app.log).start();
await new EventConsumer({ db, broker, queue: 'identity', handlers: eventHandlers, log: app.log }).start();

await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await broker.close();
    await Promise.allSettled([db.end(), redis.close()]);
    process.exit(0);
  });
}
