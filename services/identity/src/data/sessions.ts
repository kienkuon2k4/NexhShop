import { createHash, randomBytes } from 'node:crypto';
import type { RedisClient } from '@nextshop/platform/redis';

export { SESSION_COOKIE } from '@nextshop/platform/auth';

// Redis chỉ giữ hash của token: lộ dữ liệu Redis cũng không dùng được để đăng nhập.
const sessionKey = (token: string) => `sess:${createHash('sha256').update(token).digest('hex')}`;
// Mốc thu hồi phiên của một người dùng (đổi/đặt lại mật khẩu): phiên tạo trước mốc này không còn dùng được.
const revokedKey = (userId: string) => `sess-revoked:${userId}`;

/** Phiên không "ghi nhớ đăng nhập": cookie mất khi đóng trình duyệt, phía server hết hạn sau 12 giờ không dùng. */
export const SHORT_SESSION_SECONDS = 12 * 60 * 60;

export type ResolvedSession = { userId: string; persistent: boolean };

export class SessionStore {
  private readonly redis: RedisClient;
  private readonly ttlSeconds: number;

  constructor(redis: RedisClient, ttlSeconds: number) {
    this.redis = redis;
    this.ttlSeconds = ttlSeconds;
  }

  /** Thời hạn (giây) của một phiên, tính lại sau mỗi lần dùng. */
  ttlFor(persistent: boolean) {
    return persistent ? this.ttlSeconds : Math.min(SHORT_SESSION_SECONDS, this.ttlSeconds);
  }

  async create(userId: string, { persistent = true }: { persistent?: boolean } = {}): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.redis.set(sessionKey(token), JSON.stringify({ userId, createdAt: new Date().toISOString(), persistent }), {
      expiration: { type: 'EX', value: this.ttlFor(persistent) },
    });
    return token;
  }

  /** Trả về người dùng của phiên và gia hạn phiên (sliding expiration, theo thời hạn của loại phiên). */
  async resolve(token: string): Promise<ResolvedSession | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const key = sessionKey(token);
    const raw = await this.redis.get(key);
    if (!raw) return null;
    let session: { userId?: unknown; createdAt?: unknown; persistent?: unknown };
    try {
      session = JSON.parse(raw) as typeof session;
    } catch {
      return null;
    }
    if (typeof session.userId !== 'string') return null;
    const revokedAt = await this.redis.get(revokedKey(session.userId));
    if (revokedAt && !(typeof session.createdAt === 'string' && Date.parse(session.createdAt) >= Number(revokedAt))) {
      await this.redis.del(key);
      return null;
    }
    // Phiên tạo trước khi có cờ persistent được coi là phiên ghi nhớ (hành vi cũ).
    const persistent = session.persistent !== false;
    await this.redis.expire(key, this.ttlFor(persistent));
    return { userId: session.userId, persistent };
  }

  /**
   * Thu hồi mọi phiên hiện có của người dùng (vd. sau khi đặt lại mật khẩu: kẻ đã chiếm phiên bị đăng xuất).
   * Không cần biết token: ghi mốc thời gian, phiên tạo trước mốc bị từ chối ở lần dùng tới. Mốc giữ bằng thời hạn phiên.
   * Token nội bộ gateway đã cấp vẫn dùng được tới khi hết hạn (tối đa vài chục giây).
   */
  async revokeAll(userId: string): Promise<void> {
    await this.redis.set(revokedKey(userId), String(Date.now()), { expiration: { type: 'EX', value: this.ttlSeconds } });
  }

  async destroy(token: string): Promise<void> {
    await this.redis.del(sessionKey(token));
  }
}

const MAX_FAILURES = 5;
const MAX_FAILURES_PER_EMAIL = 20;
const WINDOW_SECONDS = 15 * 60;

/**
 * Khóa tạm đăng nhập sau nhiều lần sai: 5 lần theo cặp email + IP, hoặc 20 lần theo email từ mọi IP.
 * IP lấy từ X-Forwarded-For do gateway đặt; nếu web mở thẳng ra internet mà không có reverse proxy ghi đè header này,
 * kẻ dò mật khẩu có thể đổi IP giả, nên trần theo email vẫn giới hạn số lần thử. Đổi lại ai biết email
 * có thể làm chủ tài khoản bị khóa tối đa 15 phút.
 */
export class LoginThrottle {
  private readonly redis: RedisClient;

  constructor(redis: RedisClient) {
    this.redis = redis;
  }

  private keys(email: string, ip: string) {
    return { pair: `login-fail:${email}:${ip}`, email: `login-fail-email:${email}` };
  }

  async isBlocked(email: string, ip: string): Promise<boolean> {
    const keys = this.keys(email, ip);
    const [pair, total] = await this.redis.mGet([keys.pair, keys.email]);
    return Number(pair ?? 0) >= MAX_FAILURES || Number(total ?? 0) >= MAX_FAILURES_PER_EMAIL;
  }

  async recordFailure(email: string, ip: string): Promise<void> {
    for (const key of Object.values(this.keys(email, ip))) {
      const count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, WINDOW_SECONDS);
    }
  }

  /** Đăng nhập đúng: xóa đếm của IP này; đếm theo email giữ lại để kẻ dò từ IP khác không được làm lại từ đầu. */
  async reset(email: string, ip: string): Promise<void> {
    await this.redis.del(this.keys(email, ip).pair);
  }

  /** Xóa mọi đếm sai của email, từ mọi IP (sau khi chủ tài khoản chứng minh được quyền qua email). */
  async clear(email: string): Promise<void> {
    const keys = [this.keys(email, '').email];
    for await (const batch of this.redis.scanIterator({ MATCH: `login-fail:${email}:*`, COUNT: 100 })) keys.push(...batch);
    await this.redis.del(keys);
  }
}
