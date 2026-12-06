import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { createDb, ensureDatabase, type Db } from '../src/db.ts';
import { Broker, EVENTS_EXCHANGE, EventConsumer, OutboxRelay, enqueueEvent, type AnyEvent } from '../src/messaging.ts';

// Chạy với Postgres và RabbitMQ thật (npm run infra:up). Tên hàng đợi và loại sự kiện ngẫu nhiên
// theo từng lần chạy để không lẫn với service đang chạy trên cùng broker.
const DATABASE_URL = process.env.TEST_PLATFORM_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_platform_test';
const RABBITMQ_URL = process.env.RABBITMQ_URL ?? 'amqp://nextshop:nextshop@localhost:5672';
const run = randomUUID().slice(0, 8);
const type = (name: string) => `test.${run}.${name}`;
const silent = { info() {}, warn() {}, error() {} };

let db: Db;
let broker: Broker;

async function until(check: () => boolean | Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail('Hết thời gian chờ');
}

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
      PRIMARY KEY (consumer, message_id));
    CREATE TABLE IF NOT EXISTS public.effects (event_id UUID NOT NULL, note TEXT NOT NULL);`);
  broker = new Broker(RABBITMQ_URL, silent).start();
  await broker.ready();
});

after(async () => {
  const channel = broker.channel;
  if (channel) {
    for (const name of queues) await channel.deleteQueue(name).catch(() => {});
  }
  await broker.close();
  await db.end();
});

beforeEach(async () => {
  await db.query(`TRUNCATE messaging.outbox, messaging.inbox, public.effects`);
});

const queues: string[] = [];
async function consumer(name: string, handlers: Record<string, (event: AnyEvent) => Promise<void> | void>) {
  const queue = `test.${run}.${name}`;
  const instance = new EventConsumer({
    db, broker, queue, retryDelaysMs: [50, 100], log: silent,
    handlers: Object.fromEntries(Object.entries(handlers).map(([key, handle]) => [key, async (event, client) => {
      await handle(event);
      await client.query(`INSERT INTO public.effects (event_id, note) VALUES ($1, $2)`, [event.id, name]);
    }])),
  });
  queues.push(queue, instance.dlq, instance.retryQueue(1), instance.retryQueue(2));
  return instance.start();
}

/** Lấy một tin từ hàng đợi, chờ tới khi có. */
async function take(queue: string, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const message = await broker.channel!.get(queue, { noAck: true });
    if (message) return message;
    await delay(25);
  }
  return assert.fail(`Không có tin trong ${queue}`);
}

const effects = async () => (await db.query<{ event_id: string }>(`SELECT event_id FROM public.effects`)).rows;

describe('outbox → RabbitMQ → consumer', () => {
  test('relay đẩy sự kiện đã commit, consumer xử lý đúng một lần dù nhận trùng', async () => {
    await consumer('once', { [type('created')]: () => {} });
    const event = await enqueueEvent(db, { producer: 'test', type: type('created'), payload: { n: 1 } });
    const relay = new OutboxRelay(db, broker, { log: silent });
    assert.equal(await relay.flush(), 1);
    assert.equal(await relay.flush(), 0);
    await until(async () => (await effects()).length === 1);

    // Giao lại cùng tin (vd. relay gửi xong nhưng chưa kịp đánh dấu): inbox bỏ qua.
    broker.channel!.publish(EVENTS_EXCHANGE, type('created'), Buffer.from(JSON.stringify(event)));
    await delay(300);
    assert.equal((await effects()).length, 1);
    const { rows: [row] } = await db.query(`SELECT published_at FROM messaging.outbox WHERE id = $1`, [event.id]);
    assert.ok(row.published_at);
  });

  test('sự kiện trong transaction bị rollback thì không được gửi', async () => {
    const client = await db.connect();
    await client.query('BEGIN');
    await enqueueEvent(client, { producer: 'test', type: type('lost'), payload: {} });
    await client.query('ROLLBACK');
    client.release();
    assert.equal(await new OutboxRelay(db, broker, { log: silent }).flush(), 0);
  });

  test('lỗi tạm thời thì thử lại qua hàng đợi retry rồi thành công', async () => {
    let calls = 0;
    await consumer('retry', {
      [type('flaky')]: () => {
        calls += 1;
        if (calls < 3) throw new Error('lỗi tạm thời');
      },
    });
    await enqueueEvent(db, { producer: 'test', type: type('flaky'), payload: {} });
    await new OutboxRelay(db, broker, { log: silent }).flush();
    await until(async () => (await effects()).length === 1);
    assert.equal(calls, 3);
  });

  test('lỗi hạ tầng (Postgres tạm mất) không tính lượt thử: thử lại quá số lượt vẫn không vào DLQ', async () => {
    let calls = 0;
    const instance = await consumer('outage', {
      [type('outage')]: () => {
        calls += 1;
        if (calls <= 5) throw Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' });
      },
    });
    await enqueueEvent(db, { producer: 'test', type: type('outage'), payload: {} });
    await new OutboxRelay(db, broker, { log: silent }).flush();
    await until(async () => (await effects()).length === 1);
    assert.equal(calls, 6);
    assert.equal(await broker.channel!.get(instance.dlq, { noAck: true }), false);
  });

  test('lỗi mãi thì vào DLQ sau khi hết lượt thử; tin hỏng vào DLQ ngay', async () => {
    let calls = 0;
    const instance = await consumer('dlq', { [type('broken')]: () => { calls += 1; throw new Error('hỏng hẳn'); } });
    await enqueueEvent(db, { producer: 'test', type: type('broken'), payload: {} });
    await new OutboxRelay(db, broker, { log: silent }).flush();
    const dead = await take(instance.dlq);
    assert.equal(calls, 3);
    assert.equal(dead.properties.headers?.['x-attempt'], 3);
    assert.equal(dead.properties.headers?.['x-last-error'], 'hỏng hẳn');
    assert.equal((await effects()).length, 0);

    broker.channel!.publish(EVENTS_EXCHANGE, type('broken'), Buffer.from('không phải JSON'));
    assert.equal((await take(instance.dlq)).content.toString(), 'không phải JSON');
    assert.equal(calls, 3);
  });

  test('chưa có hàng đợi nào nhận: sự kiện được giữ lại, gửi được khi consumer đã chạy', async () => {
    const event = await enqueueEvent(db, { producer: 'test', type: type('early'), payload: {} });
    const relay = new OutboxRelay(db, broker, { log: silent });
    assert.equal(await relay.flush(), 0);
    const { rows: [kept] } = await db.query(`SELECT published_at, attempts FROM messaging.outbox WHERE id = $1`, [event.id]);
    assert.equal(kept.published_at, null);
    assert.equal(kept.attempts, 1);

    await consumer('late', { [type('early')]: () => {} });
    assert.equal(await relay.flush(), 1);
    await until(async () => (await effects()).some(row => row.event_id === event.id));
  });

  test('broker không kết nối được: sự kiện nằm chờ trong outbox', async () => {
    const down = new Broker('amqp://nextshop:nextshop@127.0.0.1:1', silent).start();
    await enqueueEvent(db, { producer: 'test', type: type('waiting'), payload: {} });
    assert.equal(await new OutboxRelay(db, down, { log: silent }).flush(), 0);
    const { rows } = await db.query(`SELECT 1 FROM messaging.outbox WHERE published_at IS NULL`);
    assert.equal(rows.length, 1);
    await down.close();
  });
});
