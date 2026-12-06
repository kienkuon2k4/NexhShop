import type { RedisClient } from '@nextshop/platform/redis';

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

/**
 * Đếm request theo cửa sổ cố định 1 phút trong Redis (dùng chung khi chạy nhiều gateway).
 * Redis lỗi thì cho qua: mất giới hạn tần suất tạm thời còn hơn chặn toàn bộ người dùng.
 */
export class RateLimiter {
  private readonly redis: RedisClient;
  private readonly onError: (error: unknown) => void;
  private readonly timeoutMs: number;

  constructor(redis: RedisClient, onError: (error: unknown) => void, timeoutMs = 300) {
    this.redis = redis;
    this.onError = onError;
    this.timeoutMs = timeoutMs;
  }

  async hit(bucket: string, client: string, limit: number): Promise<RateLimitResult> {
    const window = Math.floor(Date.now() / 60_000);
    const key = `ratelimit:${bucket}:${client}:${window}`;
    try {
      // Redis mất kết nối thì lệnh nằm chờ trong hàng đợi của client: không để request chờ theo.
      const [count] = await Promise.race([
        this.redis.multi().incr(key).expire(key, 60).exec() as unknown as Promise<[number, unknown]>,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Redis quá thời gian chờ')), this.timeoutMs).unref()),
      ]);
      const retryAfterSeconds = 60 - Math.floor((Date.now() / 1000) % 60);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds };
    } catch (error) {
      this.onError(error);
      return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
    }
  }
}
