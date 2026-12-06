import { createHash, randomBytes } from 'node:crypto';
import type { RedisClient } from '@nextshop/platform/redis';

export { SESSION_COOKIE } from '@nextshop/platform/auth';

// Redis chỉ giữ hash của token: lộ dữ liệu Redis cũng không dùng được để đăng nhập.
const sessionKey = (token: string) => `sess:${createHash('sha256').update(token).digest('hex')}`;

export class SessionStore {
  private readonly redis: RedisClient;
  private readonly ttlSeconds: number;

  constructor(redis: RedisClient, ttlSeconds: number) {
    this.redis = redis;
    this.ttlSeconds = ttlSeconds;
  }

  async create(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.redis.set(sessionKey(token), JSON.stringify({ userId, createdAt: new Date().toISOString() }), {
      expiration: { type: 'EX', value: this.ttlSeconds },
    });
    return token;
  }

  /** Trả về userId và gia hạn phiên (sliding expiration). */
  async resolve(token: string): Promise<string | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const key = sessionKey(token);
    const raw = await this.redis.getEx(key, { type: 'EX', value: this.ttlSeconds });
    if (!raw) return null;
    try {
      const { userId } = JSON.parse(raw) as { userId?: unknown };
      return typeof userId === 'string' ? userId : null;
    } catch {
      return null;
    }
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
}
