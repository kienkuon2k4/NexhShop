/**
 * Tracing OpenTelemetry. Import module này ĐẦU TIÊN trong server.ts (`import '@nextshop/platform/tracing'`):
 * instrumentation phải gắn trước khi Fastify, pg được nạp.
 *
 * Chỉ bật khi đặt OTEL_EXPORTER_OTLP_ENDPOINT (vd. http://tempo:4318); không đặt thì không làm gì
 * (API OpenTelemetry trả span rỗng, gần như không tốn gì). Biến chuẩn của OpenTelemetry:
 * - OTEL_SERVICE_NAME: tên service trên trace;
 * - OTEL_TRACES_SAMPLER_ARG: tỉ lệ lấy mẫu trace gốc, 0..1 (mặc định 1). Request đã có traceparent
 *   theo quyết định của bên gọi, nên một trace không bị cắt giữa chừng.
 *
 * Span tạo tự động: HTTP vào (Fastify) và ra (fetch của client nội bộ, payOS, Resend), truy vấn Postgres.
 * Sự kiện RabbitMQ: traceparent ghi trong envelope lúc vào outbox, consumer nối tiếp (xem messaging.ts),
 * nên saga đặt hàng nằm trong một trace dù sự kiện được relay gửi sau.
 */
import { context, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, ParentBasedSampler, TraceIdRatioBasedSampler, TracerProvider } from '@opentelemetry/sdk-trace';

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/+$/, '');
let provider: TracerProvider | null = null;

if (endpoint && process.env.NODE_ENV !== 'test') {
  const ratio = Number(process.env.OTEL_TRACES_SAMPLER_ARG ?? '1');
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  provider = new TracerProvider({
    resource: resourceFromAttributes({
      'service.name': process.env.OTEL_SERVICE_NAME ?? 'nextshop',
      'service.namespace': 'nextshop',
    }),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(Number.isFinite(ratio) ? ratio : 1) }),
    spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }) })],
  });
  trace.setGlobalTracerProvider(provider);
  registerInstrumentations({
    instrumentations: [
      new HttpInstrumentation({
        // Healthcheck và /metrics gọi liên tục, không có giá trị trên trace.
        ignoreIncomingRequestHook: request => /^\/(health|metrics)\b/.test(request.url ?? ''),
      }),
      // fetch của Node chạy trên undici (client nội bộ, payOS, Resend...): span ra + header traceparent.
      new UndiciInstrumentation(),
      // Bỏ span lấy kết nối từ pool (gần như tức thì, chỉ làm rối trace).
      new PgInstrumentation({ requireParentSpan: true, ignoreConnectSpans: true }),
    ],
  });
}

export const tracingEnabled = provider !== null;

/** Gửi nốt span còn trong bộ đệm (gọi khi service tắt). */
export async function shutdownTracing() {
  await provider?.shutdown().catch(() => {});
}
