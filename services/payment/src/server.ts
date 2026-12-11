// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { Broker, EventConsumer, OutboxRelay } from '@nextshop/platform/messaging';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './data/db.ts';
import { paymentHandlers, startReconciler, startRefunder } from './events/handlers.ts';
import { settlementHandlers } from './domain/settlement.ts';
import { createProvider } from './clients/provider.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
// Tạo database riêng của payment nếu chưa có (cần quyền CREATEDB; không có quyền thì database phải được tạo sẵn).
await ensureDatabase(config.databaseUrl).catch(error => console.warn('Không tự tạo được database payment:', error.message));
const db = createDb(config.databaseUrl);
// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => console.log(message));
const provider = createProvider(config);
const app = await buildApp({ config, db, provider });

const broker = new Broker(config.rabbitmqUrl, app.log).start();
const relay = new OutboxRelay(db, broker, { log: app.log }).start();
await new EventConsumer({ db, broker, queue: 'payment', handlers: { ...paymentHandlers(provider, config.autoRefundMax), ...settlementHandlers(config.settlementHoldDays) }, log: app.log }).start();
const loops = [startReconciler(db, provider, app.log), startRefunder(db, provider, app.log)];

await app.listen({ host: config.host, port: config.port });
app.log.info(`Cổng thanh toán: ${provider.name}; tự hoàn tiền: ${config.autoRefundMax && provider.refundsTo.join(', ') || 'tắt'}`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await Promise.all([app.close(), ...loops.map(loop => loop.close())]);
    await relay.close();
    await broker.close();
    await db.end().catch(() => {});
    process.exit(0);
  });
}
