// Trace đi qua outbox → RabbitMQ → consumer: span xử lý sự kiện là con của span đã phát sự kiện.
// Chạy với Postgres và RabbitMQ thật (npm run infra:up). Mỗi file test chạy ở tiến trình riêng,
// nên đặt tracer toàn cục ở đây không ảnh hưởng test khác.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { context, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { createDb, ensureDatabase, type Db } from '../src/db.ts';
import { Broker, EventConsumer, OutboxRelay, enqueueEvent } from '../src/messaging.ts';

const DATABASE_URL = process.env.TEST_PLATFORM_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_platform_test';
const RABBITMQ_URL = process.env.RABBITMQ_URL ?? 'amqp://nextshop:nextshop@localhost:5672';
const run = randomUUID().slice(0, 8);
const silent = { info() {}, warn() {}, error() {} };

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
propagation.setGlobalPropagator(new W3CTraceContextPropagator());
trace.setGlobalTracerProvider(provider);

let db: Db;
let broker: Broker;
const queue = `test.${run}.trace`;
let consumerQueues: string[] = [];

before(async () => {
  await ensureDatabase(DATABASE_URL);
  db = createDb(DATABASE_URL);
  await db.query(`
    CREATE SCHEMA IF NOT EXISTS messaging;
    CREATE TABLE IF NOT EXISTS messaging.outbox (
      id UUID PRIMARY KEY, type TEXT NOT NULL, envelope JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), published_at TIMESTAMPTZ,
      attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT);
    CREATE TABLE IF NOT EXISTS messaging.inbox (
      consumer TEXT NOT NULL, message_id UUID NOT NULL, processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (consumer, message_id));`);
  await db.query(`TRUNCATE messaging.outbox, messaging.inbox`);
  broker = new Broker(RABBITMQ_URL, silent).start();
  await broker.ready();
});

after(async () => {
  for (const name of consumerQueues) await broker.channel?.deleteQueue(name).catch(() => {});
  await broker.close();
  await db.end();
  await provider.shutdown();
});

test('sự kiện mang traceparent; span xử lý ở consumer nối vào trace của thao tác gốc', async () => {
  const type = `test.${run}.traced`;
  const seen: string[] = [];
  const consumer = new EventConsumer({
    db, broker, queue, retryDelaysMs: [50], log: silent,
    handlers: { [type]: async () => { seen.push(trace.getActiveSpan()!.spanContext().traceId); } },
  });
  consumerQueues = [queue, consumer.dlq, consumer.retryQueue(1)];
  await consumer.start();

  const tracer = trace.getTracer('test');
  const { envelope, root } = await tracer.startActiveSpan('POST /orders/checkout', async span => {
    const envelope = await enqueueEvent(db, { producer: 'test', type, payload: {} });
    span.end();
    return { envelope, root: span.spanContext() };
  });
  assert.match(envelope.traceparent ?? '', new RegExp(`^00-${root.traceId}-${root.spanId}-01$`));

  // Relay chạy ngoài ngữ cảnh request (như trong service): trace vẫn nối nhờ envelope.
  await new OutboxRelay(db, broker, { log: silent }).flush();
  const end = Date.now() + 5000;
  while (!seen.length && Date.now() < end) await delay(25);
  assert.deepEqual(seen, [root.traceId]);

  await delay(50);
  const span = exporter.getFinishedSpans().find(entry => entry.name === `process ${type}`);
  assert.ok(span, 'thiếu span xử lý sự kiện');
  assert.equal(span.spanContext().traceId, root.traceId);
  assert.equal(span.parentSpanContext?.spanId, root.spanId);
  assert.equal(span.attributes['nextshop.event.outcome'], 'ok');
  assert.equal(span.attributes['messaging.message.id'], envelope.id);
});

test('không có span đang chạy (tracing tắt hoặc tiến trình nền): envelope không có traceparent', async () => {
  const envelope = await enqueueEvent(db, { producer: 'test', type: `test.${run}.plain`, payload: {} });
  assert.equal(envelope.traceparent, undefined);
});
