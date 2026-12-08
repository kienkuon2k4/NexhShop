// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { setTimeout as delay } from 'node:timers/promises';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { Storage } from './clients/storage.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
const storage = new Storage(config.s3);
const app = await buildApp({ config, storage });
await app.listen({ host: config.host, port: config.port });

// Kho chưa sẵn sàng thì vẫn chạy (API trả 503), tạo bucket khi kho lên.
let closing = false;
void (async () => {
  for (let attempt = 1; !closing; attempt += 1) {
    try {
      await storage.ensureBucket();
      app.log.info(`Kho ảnh sẵn sàng (bucket ${storage.bucket})`);
      return;
    } catch (error) {
      if (attempt === 1 || attempt % 10 === 0) app.log.warn({ err: error }, 'Chưa kết nối được kho ảnh, đang thử lại');
      await delay(Math.min(1000 * attempt, 10_000));
    }
  }
})();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    process.exit(0);
  });
}
