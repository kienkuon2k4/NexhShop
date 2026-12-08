import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { context, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import amqp, { type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import type { EventEnvelope } from '@nextshop/contracts';
import { correlationId as currentCorrelationId, runWithContext } from './context.ts';
import { withTransaction, type Db, type Queryable, type TxClient } from './db.ts';
import { eventDuration, eventsHandled, eventsPublished } from './metrics.ts';
import { isTransientError } from './transient.ts';

/**
 * Sự kiện giữa các service, giao ít nhất một lần (at-least-once):
 * - Producer ghi sự kiện vào bảng messaging.outbox trong cùng transaction với thay đổi nghiệp vụ.
 * - OutboxRelay đọc outbox, đẩy lên exchange topic của RabbitMQ (có publisher confirm), rồi đánh dấu đã gửi.
 * - EventConsumer xử lý trong một transaction kèm ghi messaging.inbox, nên nhận trùng thì bỏ qua.
 *   Lỗi thì chuyển sang hàng đợi retry có độ trễ tăng dần; quá số lần thì vào hàng đợi DLQ để người xử lý.
 *   Lỗi do hạ tầng tạm mất (Postgres khởi động lại...) không tính là một lần thử: tin thử lại mãi tới khi được.
 *
 * Bảng (mỗi service tự tạo trong migration của mình):
 *   messaging.outbox (id UUID PK, type TEXT, envelope JSONB, created_at, published_at, attempts INT, last_error TEXT)
 *   messaging.inbox (consumer TEXT, message_id UUID, processed_at, PK (consumer, message_id))
 */
export const EVENTS_EXCHANGE = 'nextshop.events';

type Log = { info(objOrMsg: object | string, msg?: string): void; warn(obj: object, msg: string): void; error(obj: object, msg: string): void };
const consoleLog: Log = {
  info: (objOrMsg, msg) => (typeof objOrMsg === 'string' ? console.log(objOrMsg) : console.log(msg, objOrMsg)),
  warn: (obj, msg) => console.warn(msg, obj),
  error: (obj, msg) => console.error(msg, obj),
};

export type AnyEvent = EventEnvelope<string, unknown>;

const tracer = trace.getTracer('@nextshop/platform/messaging');

/** traceparent của span đang chạy (rỗng khi không bật tracing hoặc trace không được lấy mẫu). */
function currentTraceparent(): string | undefined {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier.traceparent;
}

/**
 * Ghi sự kiện vào outbox; gọi trong transaction của thay đổi nghiệp vụ.
 * correlationId mặc định lấy từ ngữ cảnh hiện tại (request HTTP hoặc sự kiện đang xử lý).
 */
export async function enqueueEvent<TType extends string, TPayload>(
  client: Queryable,
  event: { producer: string; type: TType; payload: TPayload; version?: number; correlationId?: string },
): Promise<EventEnvelope<TType, TPayload>> {
  const envelope: EventEnvelope<TType, TPayload> = {
    id: randomUUID(),
    type: event.type,
    version: event.version ?? 1,
    occurredAt: new Date().toISOString(),
    producer: event.producer,
    ...((event.correlationId ?? currentCorrelationId()) ? { correlationId: event.correlationId ?? currentCorrelationId() } : {}),
    ...(currentTraceparent() ? { traceparent: currentTraceparent() } : {}),
    payload: event.payload,
  };
  await client.query(`INSERT INTO messaging.outbox (id, type, envelope) VALUES ($1, $2, $3)`,
    [envelope.id, envelope.type, JSON.stringify(envelope)]);
  return envelope;
}

type Setup = (channel: ConfirmChannel) => Promise<void>;

/**
 * Kết nối RabbitMQ tự nối lại. Thành phần dùng broker đăng ký hàm setup (khai báo exchange/queue, consume),
 * chạy lại sau mỗi lần nối lại. Broker tắt thì service vẫn chạy; sự kiện nằm chờ trong outbox.
 */
export class Broker {
  private readonly url: string;
  private readonly log: Log;
  private readonly setups: Setup[] = [];
  private model: ChannelModel | null = null;
  private current: ConfirmChannel | null = null;
  private stopped = false;
  private loop: Promise<void> | null = null;

  constructor(url: string, log: Log = consoleLog) {
    this.url = url;
    this.log = log;
  }

  /** Kênh đang dùng được, hoặc null khi đang mất kết nối. */
  get channel() {
    return this.current;
  }

  async use(setup: Setup) {
    this.setups.push(setup);
    if (this.current) await setup(this.current);
  }

  start() {
    this.loop ??= this.run();
    return this;
  }

  /** Chờ tới khi có kênh (dùng trong test và lúc khởi động). */
  async ready(timeoutMs = 10_000) {
    const end = Date.now() + timeoutMs;
    while (!this.current) {
      if (Date.now() > end) throw new Error('Không kết nối được RabbitMQ');
      await delay(50);
    }
    return this.current;
  }

  private async run() {
    let failures = 0;
    while (!this.stopped) {
      try {
        const model = await amqp.connect(this.url, { timeout: 5000 });
        this.model = model;
        const closed = new Promise<void>(resolve => {
          model.on('close', () => resolve());
          model.on('error', error => this.log.warn({ err: error }, 'RabbitMQ lỗi kết nối'));
        });
        const channel = await model.createConfirmChannel();
        channel.on('error', error => this.log.warn({ err: error }, 'RabbitMQ lỗi kênh'));
        channel.on('close', () => { if (this.current === channel) this.current = null; void model.close().catch(() => {}); });
        await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
        for (const setup of this.setups) await setup(channel);
        this.current = channel;
        if (failures) this.log.info('Đã nối lại RabbitMQ');
        failures = 0;
        await closed;
      } catch (error) {
        failures += 1;
        if (failures === 1 || failures % 10 === 0) this.log.warn({ err: error }, 'Chưa kết nối được RabbitMQ, đang thử lại');
      }
      this.current = null;
      this.model = null;
      if (!this.stopped) await delay(Math.min(1000 * failures, 5000));
    }
  }

  async close() {
    this.stopped = true;
    await this.model?.close().catch(() => {});
    await this.loop;
  }
}

/** Đẩy sự kiện từ outbox lên RabbitMQ. Nhiều instance chạy song song được (SKIP LOCKED). */
export class OutboxRelay {
  private readonly db: Db;
  private readonly broker: Broker;
  private readonly log: Log;
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private stopped = false;
  private loop: Promise<void> | null = null;

  constructor(db: Db, broker: Broker, options: { log?: Log; intervalMs?: number; batchSize?: number } = {}) {
    this.db = db;
    this.broker = broker;
    this.log = options.log ?? consoleLog;
    this.intervalMs = options.intervalMs ?? 500;
    this.batchSize = options.batchSize ?? 100;
  }

  start() {
    this.loop ??= (async () => {
      let lastPrune = 0;
      let failing = false;
      while (!this.stopped) {
        try {
          const sent = await this.flush();
          if (failing) this.log.info('Outbox: đã đẩy được sự kiện trở lại');
          failing = false;
          if (Date.now() - lastPrune > 3600_000) {
            lastPrune = Date.now();
            await this.db.query(`DELETE FROM messaging.outbox WHERE published_at < now() - interval '7 days'`);
          }
          if (sent === this.batchSize) continue;
        } catch (error) {
          // Chỉ ghi lần đầu của mỗi đợt lỗi; chờ lâu hơn để không dồn request vào hạ tầng đang hỏng.
          if (!failing) this.log.warn({ err: error }, 'Chưa đẩy được sự kiện trong outbox');
          failing = true;
          await delay(Math.max(this.intervalMs, 2000));
          continue;
        }
        await delay(this.intervalMs);
      }
    })();
    return this;
  }

  /** Đẩy một lô sự kiện chưa gửi; trả về số sự kiện đã gửi. Không có kết nối thì trả 0. */
  async flush(): Promise<number> {
    const channel = this.broker.channel;
    if (!channel) return 0;
    return withTransaction(this.db, async client => {
      // Sự kiện gửi lại (attempts > 0) xếp sau sự kiện mới để không chặn chúng.
      const { rows } = await client.query<{ id: string; type: string; envelope: AnyEvent }>(`
        SELECT id, type, envelope FROM messaging.outbox WHERE published_at IS NULL
        ORDER BY attempts, created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED`, [this.batchSize]);
      if (!rows.length) return 0;
      // mandatory: chưa có hàng đợi nào nhận (consumer chưa chạy lần nào) thì RabbitMQ trả tin về thay vì bỏ đi.
      // RabbitMQ gửi basic.return trước basic.ack, nên sau waitForConfirms tập này đã đủ.
      const returned = new Set<string>();
      const onReturn = (message: ConsumeMessage) => {
        if (message.properties.messageId) returned.add(message.properties.messageId);
      };
      channel.on('return', onReturn);
      try {
        for (const row of rows) {
          channel.publish(EVENTS_EXCHANGE, row.type, Buffer.from(JSON.stringify(row.envelope)), {
            persistent: true, mandatory: true, messageId: row.id, type: row.type, contentType: 'application/json',
            ...(row.envelope.correlationId ? { correlationId: row.envelope.correlationId } : {}),
          });
        }
        await channel.waitForConfirms();
      } catch (error) {
        // Ghi nhận lỗi ngoài transaction này (sẽ rollback), để còn thấy sự kiện kẹt.
        await this.db.query(`UPDATE messaging.outbox SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1)`,
          [rows.map(row => row.id), (error as Error).message]).catch(() => {});
        throw error;
      } finally {
        channel.off('return', onReturn);
      }
      const delivered = rows.filter(row => !returned.has(row.id)).map(row => row.id);
      for (const row of rows) eventsPublished.inc({ type: row.type, outcome: returned.has(row.id) ? 'returned' : 'published' });
      await client.query(`UPDATE messaging.outbox SET published_at = now() WHERE id = ANY($1)`, [delivered]);
      if (returned.size) {
        await client.query(`UPDATE messaging.outbox SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1)`,
          [[...returned], 'Chưa có hàng đợi nào nhận sự kiện này; giữ lại để gửi lại']);
        const types = [...new Set(rows.filter(row => returned.has(row.id)).map(row => row.type))];
        this.log.warn({ types }, 'Sự kiện chưa có nơi nhận, sẽ gửi lại khi consumer khai báo hàng đợi');
      }
      return delivered.length;
    });
  }

  async close() {
    this.stopped = true;
    await this.loop;
  }
}

export type EventHandler = (event: AnyEvent, client: TxClient) => Promise<void>;

export const ATTEMPT_HEADER = 'x-attempt';
export const ERROR_HEADER = 'x-last-error';
/** Số lần liên tiếp tin gặp lỗi hạ tầng (chỉ dùng để tính độ trễ, không dẫn tới DLQ). */
export const OUTAGE_HEADER = 'x-outages';

/**
 * Nhận sự kiện vào hàng đợi riêng của service.
 * Hàng đợi: <queue> (bind theo type), <queue>.retry.<n> (giữ tin trong retryDelaysMs[n-1] rồi trả về <queue>),
 * <queue>.dlq (tin hỏng hoặc lỗi quá số lần, chờ người xử lý).
 */
export class EventConsumer {
  private readonly db: Db | null;
  private readonly broker: Broker;
  private readonly queue: string;
  private readonly handlers: Record<string, EventHandler>;
  private readonly retryDelaysMs: number[];
  private readonly log: Log;
  private readonly prefetch: number;

  constructor(options: {
    /**
     * null: service không có database (vd. search). Không có inbox, handler phải tự idempotent
     * và không dùng tham số client.
     */
    db: Db | null;
    broker: Broker;
    queue: string;
    handlers: Record<string, EventHandler>;
    retryDelaysMs?: number[];
    prefetch?: number;
    log?: Log;
  }) {
    this.db = options.db;
    this.broker = options.broker;
    this.queue = options.queue;
    this.handlers = options.handlers;
    this.retryDelaysMs = options.retryDelaysMs ?? [1000, 5000, 30_000, 120_000];
    this.prefetch = options.prefetch ?? 10;
    this.log = options.log ?? consoleLog;
  }

  get dlq() {
    return `${this.queue}.dlq`;
  }

  retryQueue(attempt: number) {
    return `${this.queue}.retry.${attempt}`;
  }

  async start() {
    await this.broker.use(channel => this.setup(channel));
    return this;
  }

  private async setup(channel: ConfirmChannel) {
    await channel.assertQueue(this.queue, { durable: true });
    for (const type of Object.keys(this.handlers)) await channel.bindQueue(this.queue, EVENTS_EXCHANGE, type);
    for (const [index, ttl] of this.retryDelaysMs.entries()) {
      // Hết hạn thì tin quay về hàng đợi chính qua default exchange.
      await channel.assertQueue(this.retryQueue(index + 1), {
        durable: true,
        arguments: { 'x-message-ttl': ttl, 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': this.queue },
      });
    }
    await channel.assertQueue(this.dlq, { durable: true });
    await channel.prefetch(this.prefetch);
    await channel.consume(this.queue, message => {
      if (message) void this.handle(channel, message);
    });
  }

  private async handle(channel: ConfirmChannel, message: ConsumeMessage) {
    const attempt = Number(message.properties.headers?.[ATTEMPT_HEADER] ?? 0);
    let event: AnyEvent;
    try {
      event = JSON.parse(message.content.toString('utf8')) as AnyEvent;
      if (typeof event?.id !== 'string' || typeof event.type !== 'string') throw new Error('Thiếu id hoặc type');
    } catch (error) {
      await this.forward(channel, message, this.dlq, attempt, error as Error);
      return;
    }
    const handler = this.handlers[event.type];
    const labels = { queue: this.queue, type: event.type };
    if (!handler) {
      eventsHandled.inc({ ...labels, outcome: 'ignored' });
      channel.ack(message);
      return;
    }
    // Xử lý trong ngữ cảnh của luồng nghiệp vụ gốc: log và sự kiện phát ra tiếp mang cùng correlationId;
    // span xử lý là con của span đã phát sự kiện (traceparent trong envelope), nên saga nằm trong một trace.
    const parent = event.traceparent ? propagation.extract(ROOT_CONTEXT, { traceparent: event.traceparent }) : ROOT_CONTEXT;
    await tracer.startActiveSpan(`process ${event.type}`, {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'rabbitmq', 'messaging.destination.name': this.queue,
        'messaging.message.id': event.id, 'messaging.operation.type': 'process', 'nextshop.event.attempt': attempt,
      },
    }, parent, async span => {
      try {
        const outcome = await runWithContext({ correlationId: event.correlationId ?? event.id },
          () => this.process(channel, message, event, handler, attempt, labels));
        span.setAttribute('nextshop.event.outcome', outcome);
        if (outcome === 'retry' || outcome === 'dlq') span.setStatus({ code: SpanStatusCode.ERROR });
      } finally {
        span.end();
      }
    });
  }

  private async process(channel: ConfirmChannel, message: ConsumeMessage, event: AnyEvent, handler: EventHandler, attempt: number,
    labels: { queue: string; type: string }): Promise<'ok' | 'duplicate' | 'outage' | 'retry' | 'dlq'> {
    const stop = eventDuration.startTimer(labels);
    try {
      let fresh = true;
      if (this.db) {
        await withTransaction(this.db, async client => {
          const inserted = await client.query(`
            INSERT INTO messaging.inbox (consumer, message_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [this.queue, event.id]);
          fresh = !!inserted.rowCount;
          if (fresh) await handler(event, client);
        });
      } else {
        await handler(event, undefined as unknown as TxClient);
      }
      const seconds = stop();
      eventsHandled.inc({ ...labels, outcome: fresh ? 'ok' : 'duplicate' });
      this.log.info({ eventId: event.id, type: event.type, queue: this.queue, duplicate: !fresh, ms: Math.round(seconds * 1000) },
        'Đã xử lý sự kiện');
      channel.ack(message);
      return fresh ? 'ok' : 'duplicate';
    } catch (error) {
      trace.getActiveSpan()?.recordException(error as Error);
      stop();
      if (isTransientError(error) && this.retryDelaysMs.length) {
        const outages = Number(message.properties.headers?.[OUTAGE_HEADER] ?? 0) + 1;
        if (outages === 1 || outages % 10 === 0) {
          this.log.warn({ err: error, eventId: event.id, type: event.type, outages },
            'Hạ tầng tạm gián đoạn khi xử lý sự kiện, sẽ thử lại');
        }
        // Độ trễ tăng dần nhưng không dùng mức dài nhất, để hạ tầng lên lại là xử lý tiếp sớm.
        eventsHandled.inc({ ...labels, outcome: 'outage' });
        const queue = this.retryQueue(Math.min(outages, Math.max(1, this.retryDelaysMs.length - 1)));
        await this.forward(channel, message, queue, attempt, error as Error, { [OUTAGE_HEADER]: outages });
        return 'outage';
      }
      const next = attempt + 1;
      const target = next <= this.retryDelaysMs.length ? this.retryQueue(next) : this.dlq;
      eventsHandled.inc({ ...labels, outcome: target === this.dlq ? 'dlq' : 'retry' });
      this.log.warn({ err: error, eventId: event.id, type: event.type, attempt: next },
        target === this.dlq ? 'Xử lý sự kiện thất bại, chuyển vào DLQ' : 'Xử lý sự kiện thất bại, sẽ thử lại');
      await this.forward(channel, message, target, next, error as Error);
      return target === this.dlq ? 'dlq' : 'retry';
    }
  }

  /** Chuyển tin sang hàng đợi khác (chờ broker xác nhận) rồi mới ack tin gốc. */
  private async forward(channel: ConfirmChannel, message: ConsumeMessage, queue: string, attempt: number, error: Error,
    extraHeaders: Record<string, unknown> = { [OUTAGE_HEADER]: 0 }) {
    try {
      channel.sendToQueue(queue, message.content, {
        ...message.properties,
        persistent: true,
        headers: {
          ...message.properties.headers, ...extraHeaders,
          [ATTEMPT_HEADER]: attempt, [ERROR_HEADER]: error.message.slice(0, 500),
        },
      });
      await channel.waitForConfirms();
      channel.ack(message);
    } catch (forwardError) {
      // Kênh hỏng: không ack, RabbitMQ sẽ giao lại tin khi kết nối lại.
      this.log.error({ err: forwardError }, 'Không chuyển được tin sang hàng đợi retry/DLQ');
    }
  }
}
