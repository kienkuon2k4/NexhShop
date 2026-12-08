// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { Broker, EventConsumer, OutboxRelay } from '@nextshop/platform/messaging';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDb, migrate } from './data/db.ts';
import { productReviewHandlers } from './modules/catalog/review.ts';
import { inventoryEventHandlers } from './modules/inventory/repository.ts';
import { createProductReviewer } from './modules/moderation/checker.ts';
import { createRedis } from './data/redis.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
const db = createDb(config.databaseUrl);
const redis = await createRedis(config.redisUrl);
const app = await buildApp({ config, db, redis });

// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => app.log.info(message));

// Đẩy sự kiện trong outbox (shop.approved, stock.reserved...) lên RabbitMQ. Broker tắt thì sự kiện nằm chờ, gửi khi nối lại.
const broker = new Broker(config.rabbitmqUrl, app.log).start();
const relay = new OutboxRelay(db, broker, { log: app.log }).start();
// Kho tham gia saga đặt hàng: giữ hàng, trả lại, xuất kho, nhập lại hàng trả theo sự kiện của service ordering.
await new EventConsumer({ db, broker, queue: 'core', handlers: inventoryEventHandlers, log: app.log }).start();
// Kiểm duyệt AI chạy nền cho sản phẩm người bán đăng (chữ và ảnh), hàng đợi riêng vì mỗi lần gọi AI có thể mất vài giây.
const reviewer = createProductReviewer(config.openaiApiKey, config.mediaUrl);
if (reviewer) {
  await new EventConsumer({
    db, broker, queue: 'core.review', handlers: productReviewHandlers(reviewer, app.log), prefetch: 4, log: app.log,
  }).start();
}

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
