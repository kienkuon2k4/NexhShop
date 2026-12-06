import pg from 'pg';
import { CHANNEL } from './repository.ts';

type Log = { info: (message: string) => void; warn: (obj: object, message: string) => void };
type Listener = () => void;

/**
 * Phân phát "có thông báo mới" tới các kết nối SSE của tiến trình này. Mỗi bản service giữ một kết nối LISTEN riêng
 * tới Postgres, nên chạy nhiều bản vẫn đúng mà không cần Redis. Tín hiệu chỉ là "người dùng X có thông báo mới":
 * kết nối SSE tự đọc các thông báo sau id cuối đã gửi, nên tín hiệu trùng hay lỡ một lần không làm sai gì.
 * Mất kết nối LISTEN thì nối lại và đánh thức mọi kết nối để chúng tự đọc bù.
 */
export class NotificationHub {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly databaseUrl: string;
  private readonly log: Log;
  private client: pg.Client | null = null;
  private stopped = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private attempt = 0;

  constructor(databaseUrl: string, log: Log) {
    this.databaseUrl = databaseUrl;
    this.log = log;
  }

  start() {
    void this.connect();
    return this;
  }

  /** Số kết nối SSE đang mở (để kiểm tra / health). */
  get connections() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  get listening() {
    return this.client !== null;
  }

  subscribe(userId: string, listener: Listener) {
    let set = this.listeners.get(userId);
    if (!set) this.listeners.set(userId, set = new Set());
    set.add(listener);
    return () => {
      set.delete(listener);
      if (!set.size && this.listeners.get(userId) === set) this.listeners.delete(userId);
    };
  }

  /** Báo có thông báo mới cho một người (dùng trực tiếp khi không qua Postgres, vd. trong test). */
  notify(userId: string) {
    for (const listener of this.listeners.get(userId) ?? []) listener();
  }

  private wakeAll() {
    for (const set of this.listeners.values()) for (const listener of set) listener();
  }

  private async connect() {
    if (this.stopped) return;
    const client = new pg.Client({ connectionString: this.databaseUrl, connectionTimeoutMillis: 5000 });
    client.on('notification', message => {
      if (message.channel === CHANNEL && message.payload) this.notify(message.payload);
    });
    client.on('error', error => this.lost(client, error));
    client.on('end', () => this.lost(client, new Error('Kết nối LISTEN bị đóng')));
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
    } catch (error) {
      this.lost(client, error as Error);
      return;
    }
    if (this.stopped) {
      await client.end().catch(() => {});
      return;
    }
    this.client = client;
    if (this.attempt > 0) this.log.info('Thông báo: đã nối lại LISTEN');
    this.attempt = 0;
    // Có thể đã lỡ tín hiệu trong lúc mất kết nối.
    this.wakeAll();
  }

  private lost(client: pg.Client, error: Error) {
    if (this.stopped || this.retryTimer) return;
    if (this.client && this.client !== client) return;
    this.client = null;
    client.removeAllListeners('end');
    client.end().catch(() => {});
    if (this.attempt === 0) this.log.warn({ err: error }, 'Thông báo: mất kết nối LISTEN, đang nối lại');
    const delay = Math.min(500 * 2 ** this.attempt++, 10_000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, delay);
  }

  async close() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const client = this.client;
    this.client = null;
    if (client) {
      client.removeAllListeners('end');
      await client.end().catch(() => {});
    }
  }
}
