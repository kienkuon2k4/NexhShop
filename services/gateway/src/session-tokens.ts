import { createHash } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { internalApi } from '@nextshop/contracts';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';
import { AppError } from '@nextshop/platform/http';

type Entry = { token: string; expiresAt: number };

/** token null: đi tiếp như khách. unavailable: vì identity không trả lời (không phải phiên sai). */
export type Exchange = { token: string | null; unavailable: boolean };

const hash = (sessionToken: string) => createHash('sha256').update(sessionToken).digest('hex');

/**
 * Đổi cookie phiên của trình duyệt lấy token nội bộ ngắn hạn ở identity (phantom token).
 * Token được nhớ tạm vài giây để mỗi lần tải trang (nhiều request song song) chỉ hỏi identity một lần.
 */
export class SessionTokenExchanger {
  private readonly cache = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<Exchange>>();
  private readonly call: InternalClient;
  private readonly cacheMs: number;
  private readonly log: FastifyBaseLogger;
  private readonly now: () => number;

  constructor(options: { call: InternalClient; log: FastifyBaseLogger; cacheMs?: number; now?: () => number }) {
    this.call = options.call;
    this.log = options.log;
    this.cacheMs = options.cacheMs ?? 15_000;
    this.now = options.now ?? Date.now;
  }

  /**
   * Token cho phiên. Phiên không hợp lệ hoặc identity không trả lời thì token null:
   * request đi tiếp như khách (xem danh mục vẫn được), route cần đăng nhập ở service sẽ trả 401.
   */
  async tokenFor(sessionToken: string): Promise<Exchange> {
    // Cookie không thể là phiên hợp lệ (rỗng, quá dài): khỏi hỏi identity.
    if (!internalApi.sessionToken.request.safeParse({ sessionToken }).success) return { token: null, unavailable: false };
    const key = hash(sessionToken);
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return { token: cached.token, unavailable: false };
    this.cache.delete(key);

    const inflight = this.pending.get(key);
    if (inflight) return inflight;
    const request = this.exchange(key, sessionToken).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }

  /** Quên token của phiên (khi đăng xuất), để phiên đã hủy không còn dùng được nhờ bộ nhớ tạm. */
  forget(sessionToken: string) {
    this.cache.delete(hash(sessionToken));
  }

  private async exchange(key: string, sessionToken: string) {
    try {
      const { token, expiresIn } = await callInternal(this.call, internalApi.sessionToken, { body: { sessionToken } });
      // Giữ token ít hơn hạn của nó ít nhất 10 giây để service không nhận token sắp hết hạn.
      const keepMs = Math.min(this.cacheMs, (expiresIn - 10) * 1000);
      if (keepMs > 0) {
        this.pruneIfLarge();
        this.cache.set(key, { token, expiresAt: this.now() + keepMs });
      }
      return { token, unavailable: false };
    } catch (error) {
      if (error instanceof AppError && error.status === 401) return { token: null, unavailable: false };
      this.log.warn({ err: error }, 'Không đổi được phiên lấy token, chuyển tiếp như khách');
      return { token: null, unavailable: true };
    }
  }

  private pruneIfLarge() {
    if (this.cache.size < 10_000) return;
    const now = this.now();
    for (const [key, entry] of this.cache) if (entry.expiresAt <= now) this.cache.delete(key);
  }
}
