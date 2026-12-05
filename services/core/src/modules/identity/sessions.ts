import { createHash, randomBytes } from 'node:crypto';
import type { RedisClient } from '../../redis.ts';

export const SESSION_COOKIE = 'nextshop_session';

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
const WINDOW_SECONDS = 15 * 60;

/**
 * Khóa tạm đăng nhập sau nhiều lần sai, theo cặp email + IP.
 * Khi TRUST_PROXY=false, IP là địa chỉ của web server nên thực tế khóa theo email:
 * chặn dò mật khẩu, đổi lại ai biết email có thể làm chủ tài khoản bị khóa 15 phút.
 */
export class LoginThrottle {
  private readonly redis: RedisClient;

  constructor(redis: RedisClient) {
    this.redis = redis;
  }

  private key(email: string, ip: string) {
    return `login-fail:${email}:${ip}`;
  }

  async isBlocked(email: string, ip: string): Promise<boolean> {
    const count = Number(await this.redis.get(this.key(email, ip)) ?? 0);
    return count >= MAX_FAILURES;
  }

  async recordFailure(email: string, ip: string): Promise<void> {
    const key = this.key(email, ip);
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, WINDOW_SECONDS);
  }

  async reset(email: string, ip: string): Promise<void> {
    await this.redis.del(this.key(email, ip));
  }
}
