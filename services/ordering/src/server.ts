// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { Broker, EventConsumer, OutboxRelay } from '@nextshop/platform/messaging';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './data/db.ts';
import { FlashGate } from './domain/flash-gate.ts';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { createRedis } from '@nextshop/platform/redis';
import { sagaHandlers, startPaymentExpiry, startShippingSandbox } from './events/saga.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
// Tạo database riêng của ordering nếu chưa có (cần quyền CREATEDB; không có quyền thì database phải được tạo sẵn).
await ensureDatabase(config.databaseUrl).catch(error => console.warn('Không tự tạo được database ordering:', error.message));
const db = createDb(config.databaseUrl);
// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => console.log(message));
// Redis chỉ dùng cho cổng suất flash sale: chưa lên thì cổng mở, kho vẫn kiểm suất.
const redis = await createRedis(config.redisUrl);
const gate = new FlashGate(redis, { warn: (obj, msg) => console.warn(msg, obj) });
const app = await buildApp({ config, db, gate });

// RabbitMQ chưa sẵn sàng thì service vẫn nhận đơn: yêu cầu nằm trong outbox, gửi khi nối lại.
const broker = new Broker(config.rabbitmqUrl, app.log).start();
const relay = new OutboxRelay(db, broker, { log: app.log }).start();
await new EventConsumer({
  db, broker, queue: 'ordering', handlers: sagaHandlers({ paymentTimeoutMs: config.paymentTimeoutMs, gate }), log: app.log,
}).start();
const expiry = startPaymentExpiry(db, app.log);
const shipping = config.shippingSandbox && startShippingSandbox(db, app.log, config.shippingSandbox);

await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    expiry.close();
    shipping?.close();
    await app.close();
    await relay.close();
    await broker.close();
    await db.end().catch(() => {});
    redis.destroy();
    process.exit(0);
  });
}
