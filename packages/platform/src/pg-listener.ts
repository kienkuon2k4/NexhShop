import pg from 'pg';

type Log = { info: (message: string) => void; warn: (obj: object, message: string) => void };
/** Nhận khóa vừa đổi; ALL: có thể đã lỡ tín hiệu (vừa nối lại LISTEN), nên đọc lại toàn bộ. */
type Listener = (key: string) => void;

/** Khóa đặc biệt: nhận tín hiệu của mọi khóa (vd. quản trị viên theo dõi mọi hội thoại). */
export const ALL = '*';

/**
 * Phân phát tín hiệu Postgres NOTIFY tới các kết nối thời gian thực (SSE) của tiến trình này, theo khóa (payload của
 * NOTIFY, thường là id người dùng). Mỗi bản service giữ một kết nối LISTEN riêng, nên chạy nhiều bản vẫn đúng mà không
 * cần Redis; pg_notify chỉ phát khi transaction commit nên không bao giờ báo dữ liệu chưa ghi xong.
 * Tín hiệu chỉ nói "khóa X vừa đổi": bên nhận tự đọc lại dữ liệu, nên tín hiệu trùng hay lỡ không làm sai.
 * Mất kết nối LISTEN thì nối lại (chậm dần) và đánh thức mọi bên nhận để chúng tự đọc bù.
 */
export class PgListener {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly databaseUrl: string;
  private readonly channel: string;
  private readonly log: Log;
  private client: pg.Client | null = null;
  private stopped = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private attempt = 0;

  constructor(options: { databaseUrl: string; channel: string; log: Log }) {
    if (!/^[a-z_][a-z0-9_]*$/.test(options.channel)) throw new Error(`Tên kênh không hợp lệ: ${options.channel}`);
    this.databaseUrl = options.databaseUrl;
    this.channel = options.channel;
    this.log = options.log;
  }

  start() {
    void this.connect();
    return this;
  }

  /** Số bên nhận đang đăng ký (kết nối SSE đang mở). */
  get connections() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  get listening() {
    return this.client !== null;
  }

  /** Đăng ký nhận tín hiệu của một khóa (hoặc ALL); trả hàm hủy đăng ký. */
  subscribe(key: string, listener: Listener) {
    let set = this.listeners.get(key);
    if (!set) this.listeners.set(key, set = new Set());
    set.add(listener);
    return () => {
      set.delete(listener);
      if (!set.size && this.listeners.get(key) === set) this.listeners.delete(key);
    };
  }

  /** Phát tín hiệu cho một khóa trong tiến trình (không qua Postgres). */
  notify(key: string) {
    for (const listener of this.listeners.get(key) ?? []) listener(key);
    if (key !== ALL) for (const listener of this.listeners.get(ALL) ?? []) listener(key);
  }

  private wakeAll() {
    for (const set of this.listeners.values()) for (const listener of set) listener(ALL);
  }

  private async connect() {
    if (this.stopped) return;
    const client = new pg.Client({ connectionString: this.databaseUrl, connectionTimeoutMillis: 5000 });
    client.on('notification', message => {
      if (message.channel === this.channel && message.payload) this.notify(message.payload);
    });
    client.on('error', error => this.lost(client, error));
    client.on('end', () => this.lost(client, new Error('Kết nối LISTEN bị đóng')));
    try {
      await client.connect();
      await client.query(`LISTEN ${this.channel}`);
    } catch (error) {
      this.lost(client, error as Error);
      return;
    }
    if (this.stopped) {
      client.removeAllListeners('end');
      await client.end().catch(() => {});
      return;
    }
    this.client = client;
    if (this.attempt > 0) this.log.info(`LISTEN ${this.channel}: đã nối lại`);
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
    if (this.attempt === 0) this.log.warn({ err: error }, `LISTEN ${this.channel}: mất kết nối, đang nối lại`);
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
