import { createHash, randomBytes } from 'node:crypto';
import type { RedisClient } from '@nextshop/platform/redis';

export const LINK_TOKEN_SECONDS = 30 * 60;
const COOLDOWN_SECONDS = 60;

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Token một lần trong link gửi qua email (đặt lại mật khẩu, đổi email): 32 byte, hết hạn sau 30 phút.
 * Redis chỉ giữ hash của token: lộ Redis cũng không dùng được link. Mỗi người dùng chỉ link mới nhất còn hiệu lực.
 */
export class LinkTokens<T extends { userId: string }> {
  private readonly redis: RedisClient;
  private readonly prefix: string;

  constructor(redis: RedisClient, prefix: string) {
    this.redis = redis;
    this.prefix = prefix;
  }

  private key(tokenHash: string) {
    return `${this.prefix}:${tokenHash}`;
  }

  private latestKey(userId: string) {
    return `${this.prefix}-user:${userId}`;
  }

  private cooldownKey(subject: string) {
    return `${this.prefix}-cooldown:${subject}`;
  }

  /** Mỗi `subject` (email hoặc người dùng) một yêu cầu mỗi phút: trả về false khi vừa yêu cầu xong. */
  async startCooldown(subject: string): Promise<boolean> {
    return await this.redis.set(this.cooldownKey(subject), '1', { NX: true, EX: COOLDOWN_SECONDS }) !== null;
  }

  async endCooldown(subject: string): Promise<void> {
    await this.redis.del(this.cooldownKey(subject));
  }

  async issue(data: T): Promise<string> {
    await this.revoke(data.userId);
    const token = randomBytes(32).toString('base64url');
    await this.redis.set(this.key(hash(token)), JSON.stringify(data), { EX: LINK_TOKEN_SECONDS });
    await this.redis.set(this.latestKey(data.userId), hash(token), { EX: LINK_TOKEN_SECONDS });
    return token;
  }

  /** Đổi token lấy dữ liệu. getDel: chỉ dùng được một lần kể cả khi hai request tới cùng lúc. */
  async redeem(token: string): Promise<T | null> {
    const raw = await this.redis.getDel(this.key(hash(token)));
    if (!raw) return null;
    const data = JSON.parse(raw) as T;
    await this.redis.del(this.latestKey(data.userId));
    return data;
  }

  /** Hủy link còn hiệu lực của người dùng. */
  async revoke(userId: string): Promise<void> {
    const latest = await this.redis.getDel(this.latestKey(userId));
    if (latest) await this.redis.del(this.key(latest));
  }
}

export type PasswordResetLink = { userId: string; email: string };
export const passwordResetTokens = (redis: RedisClient) => new LinkTokens<PasswordResetLink>(redis, 'pwreset');

export type EmailChangeLink = { userId: string; from: string; to: string };
export const emailChangeTokens = (redis: RedisClient) => new LinkTokens<EmailChangeLink>(redis, 'emailchange');
