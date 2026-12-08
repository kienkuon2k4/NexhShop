import { createServer, type Server } from 'node:http';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Metrics Prometheus của tiến trình. Phục vụ trên cổng nội bộ riêng (METRICS_PORT, mặc định 9464), không qua gateway,
 * để /metrics không lộ ra internet và không lẫn với API.
 */
export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const httpDuration = new Histogram({
  name: 'http_server_duration_seconds',
  help: 'Thời gian xử lý request HTTP',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

export const eventsHandled = new Counter({
  name: 'events_handled_total',
  help: 'Sự kiện RabbitMQ đã xử lý theo kết quả (ok, duplicate, retry, outage, dlq, ignored)',
  labelNames: ['queue', 'type', 'outcome'] as const,
  registers: [registry],
});

export const eventDuration = new Histogram({
  name: 'event_handler_duration_seconds',
  help: 'Thời gian xử lý một sự kiện',
  labelNames: ['queue', 'type'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [registry],
});

export const eventsPublished = new Counter({
  name: 'outbox_published_total',
  help: 'Sự kiện đã đẩy từ outbox lên RabbitMQ (published) hoặc bị trả lại vì chưa có hàng đợi nhận (returned)',
  labelNames: ['type', 'outcome'] as const,
  registers: [registry],
});

/** Gắn nhãn chung cho mọi metric (vd. service="core"). Gọi một lần lúc khởi động. */
export function setServiceLabel(service: string) {
  registry.setDefaultLabels({ service });
}

/** Cổng metrics từ METRICS_PORT; không đặt thì không mở (dev chạy nhiều service trên một máy). */
export function metricsPortFromEnv(env: NodeJS.ProcessEnv = process.env): number | null {
  const port = Number(env.METRICS_PORT);
  return Number.isInteger(port) && port > 0 ? port : null;
}

/** Mở cổng /metrics; port 0 hoặc null thì không mở. */
export function startMetricsServer(port: number | null, host = '0.0.0.0'): Server | null {
  if (!port) return null;
  const server = createServer(async (request, response) => {
    if (request.url !== '/metrics') {
      response.writeHead(404).end();
      return;
    }
    try {
      const body = await registry.metrics();
      response.writeHead(200, { 'content-type': registry.contentType }).end(body);
    } catch (error) {
      response.writeHead(500).end((error as Error).message);
    }
  });
  server.on('error', error => console.warn('Không mở được cổng metrics:', error.message));
  server.listen(port, host);
  server.unref();
  return server;
}
