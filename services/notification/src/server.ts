// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { createInternalClient } from '@nextshop/platform/internal';
import { Broker, EventConsumer } from '@nextshop/platform/messaging';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './data/db.ts';
import { resendSender, startEmailLoop } from './domain/email.ts';
import { notificationHandlers } from './events/handlers.ts';
import { CHANNEL } from './data/repository.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
// Tạo database riêng của notification nếu chưa có (cần quyền CREATEDB; không có quyền thì database phải được tạo sẵn).
await ensureDatabase(config.databaseUrl).catch(error => console.warn('Không tự tạo được database notification:', error.message));
const db = createDb(config.databaseUrl);
// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => console.log(message));

const listener = new PgListener({
  databaseUrl: config.databaseUrl, channel: CHANNEL,
  log: { info: message => console.log(message), warn: (obj, message) => console.warn(message, obj) },
}).start();
const sender = config.resendApiKey ? resendSender(config.resendApiKey) : null;
const app = await buildApp({ config, db, listener, newsletterSender: sender });
const broker = new Broker(config.rabbitmqUrl, app.log).start();
await new EventConsumer({ db, broker, queue: 'notification', handlers: notificationHandlers(config.webUrl), log: app.log }).start();
const emails = startEmailLoop({
  db,
  sender,
  identity: createInternalClient({ name: 'tài khoản', baseUrl: config.identityUrl, key: config.internalApiKey }),
  from: config.emailFrom,
  log: app.log,
});

await app.listen({ host: config.host, port: config.port });
if (!config.resendApiKey) app.log.info('Chưa đặt RESEND_API_KEY: thông báo trong ứng dụng vẫn chạy, email được ghi SKIPPED');

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await emails.close();
    await listener.close();
    await broker.close();
    await db.end().catch(() => {});
    process.exit(0);
  });
}
