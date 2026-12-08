import { randomUUID } from 'node:crypto';
import { trace } from '@opentelemetry/api';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { CORRELATION_HEADER, CORRELATION_PATTERN, currentContext, runWithContext } from './context.ts';
import { errorHandler } from './http.ts';
import { httpDuration, setServiceLabel } from './metrics.ts';
import { shutdownTracing } from './tracing.ts';

export type ServiceAppOptions = {
  /** Tên service: gắn vào mọi dòng log và mọi metric. */
  name: string;
  env: 'development' | 'test' | 'production';
  logLevel: string;
  bodyLimit?: number;
  /** Tùy chọn Fastify thêm (vd. trustProxy của gateway). */
  fastify?: Omit<FastifyServerOptions, 'logger' | 'bodyLimit' | 'genReqId' | 'requestIdHeader'>;
};

/**
 * Fastify với các phần chung của mọi service:
 * - mã request lấy từ x-request-id (gateway đặt; không hợp lệ thì tạo mới) và trả lại trong response;
 * - ngữ cảnh correlation id cho cả request (log, lời gọi API nội bộ, sự kiện phát ra đều mang theo);
 * - log JSON có tên service và correlationId; mỗi request một dòng (trừ healthcheck);
 * - metric thời gian xử lý theo route mẫu (không theo URL thật, tránh bùng số chuỗi metric);
 * - /health/live: tiến trình còn sống (cho liveness probe; /health của từng service là readiness);
 * - khi bật tracing (tracing.ts): span HTTP mang tên route mẫu, log mang traceId để nhảy sang trace;
 * - errorHandler chung.
 */
export function createServiceApp(options: ServiceAppOptions) {
  setServiceLabel(options.name);
  const app = Fastify({
    ...options.fastify,
    logger: options.env === 'test' ? false : {
      level: options.logLevel,
      base: { service: options.name },
      // Log ghi trong lúc xử lý sự kiện (không có request) vẫn có correlationId.
      mixin: () => {
        const context = currentContext();
        const span = trace.getActiveSpan()?.spanContext();
        return {
          ...(context ? { correlationId: context.correlationId } : {}),
          ...(span && span.traceFlags & 1 ? { traceId: span.traceId } : {}),
        };
      },
    },
    bodyLimit: options.bodyLimit ?? 1024 * 1024,
    // Log request tự ghi ở onResponse: một dòng mỗi request, bỏ qua healthcheck (Docker/k8s gọi vài giây một lần).
    disableRequestLogging: true,
    requestIdHeader: false,
    genReqId: request => {
      const given = request.headers[CORRELATION_HEADER];
      return typeof given === 'string' && CORRELATION_PATTERN.test(given) ? given : randomUUID();
    },
  });
  app.setErrorHandler(errorHandler);

  // Chạy phần còn lại của request trong ngữ cảnh (done gọi trong run nên các hook và handler sau đều thấy).
  app.addHook('onRequest', (request, _reply, done) => {
    // Span HTTP của instrumentation chỉ có tên "GET"; đặt theo route mẫu (không theo URL thật).
    const route = request.routeOptions.url;
    if (route) trace.getActiveSpan()?.updateName(`${request.method} ${route}`).setAttribute('http.route', route);
    runWithContext({ correlationId: request.id }, done);
  });
  app.addHook('onSend', async (request, reply) => {
    reply.header(CORRELATION_HEADER, request.id);
  });
  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions.url ?? 'unmatched';
    httpDuration.observe({ method: request.method, route, status: String(reply.statusCode) }, reply.elapsedTime / 1000);
    if (route.startsWith('/health')) return;
    const level = reply.statusCode >= 500 ? 'error' : 'info';
    request.log[level]({
      method: request.method, url: request.url, route, status: reply.statusCode, ms: Math.round(reply.elapsedTime),
    }, 'request');
  });

  app.addHook('onClose', shutdownTracing);
  app.get('/health/live', async () => ({ status: 'ok' }));
  return app;
}
