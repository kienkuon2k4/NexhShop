import type { RedisClient } from '@nextshop/platform/redis';

type Log = { warn: (obj: object, msg: string) => void };

/**
 * Cổng suất flash sale (Redis + Lua, mỗi thao tác nguyên tử).
 *
 * Core là nguồn sự thật: suất flash sale bị trừ khi kho giữ hàng, dưới khóa dòng sản phẩm, nên không bao giờ bán vượt.
 * Cổng này chỉ để lúc cao điểm từ chối ngay (409) các lần đặt hàng chắc chắn vượt suất, thay vì nhận hết vào saga rồi
 * để kho từ chối từng cái sau vài giây.
 *
 * - `ordering:flash:{productId}`: hash { startedAt, remaining } khi flash sale có giới hạn suất đang chạy;
 *   { startedAt } khi không giới hạn (không chặn); { endedAt } sau khi kết thúc (chặn sự kiện cũ đến muộn).
 * - `ordering:flash:hold:{checkoutId}`: suất lần đặt hàng đang giữ, { khóa sản phẩm → "startedAt|số lượng" },
 *   trả lại khi kho từ chối; bỏ khi kho đã giữ hàng (kho đã trừ suất thật).
 *
 * Redis lỗi khi nhận đặt hàng thì cổng mở (không chặn): kho vẫn kiểm. Bộ đếm có thể lệch nếu service chết giữa chừng;
 * flash sale mới ghi đè bộ đếm.
 */
const productKey = (productId: string) => `ordering:flash:${productId}`;
const holdKey = (checkoutId: string) => `ordering:flash:hold:${checkoutId}`;

const HOLD_TTL_SECONDS = 24 * 3600;
const SALE_TTL_SECONDS = 30 * 24 * 3600;
const TOMBSTONE_TTL_SECONDS = 7 * 24 * 3600;

// KEYS: hold, sản phẩm...; ARGV: ttl, số lượng theo thứ tự sản phẩm.
// Trả { 2 } nếu lần đặt hàng này đã giữ suất rồi (gửi lại), { 0, vị trí, còn lại } nếu thiếu suất, { 1 } nếu giữ được.
const TAKE = `
if redis.call('EXISTS', KEYS[1]) == 1 then return {2} end
for i = 2, #KEYS do
  local remaining = redis.call('HGET', KEYS[i], 'remaining')
  if remaining and tonumber(remaining) < tonumber(ARGV[i]) then return {0, i - 1, tonumber(remaining)} end
end
local held = 0
for i = 2, #KEYS do
  if redis.call('HEXISTS', KEYS[i], 'remaining') == 1 then
    redis.call('HINCRBY', KEYS[i], 'remaining', -tonumber(ARGV[i]))
    redis.call('HSET', KEYS[1], KEYS[i], redis.call('HGET', KEYS[i], 'startedAt') .. '|' .. ARGV[i])
    held = held + 1
  end
end
if held > 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {1}`;

// KEYS: hold. Trả suất về flash sale đã cấp nó (flash sale khác thì thôi), rồi xóa hold.
const RELEASE = `
local entries = redis.call('HGETALL', KEYS[1])
for i = 1, #entries, 2 do
  local sep = string.find(entries[i + 1], '|', 1, true)
  local startedAt = string.sub(entries[i + 1], 1, sep - 1)
  if redis.call('HGET', entries[i], 'startedAt') == startedAt and redis.call('HEXISTS', entries[i], 'remaining') == 1 then
    redis.call('HINCRBY', entries[i], 'remaining', tonumber(string.sub(entries[i + 1], sep + 1)))
  end
end
redis.call('DEL', KEYS[1])
return #entries / 2`;

// KEYS: sản phẩm; ARGV: startedAt, quota ('' = không giới hạn), ttl. Bỏ qua sự kiện cũ hơn trạng thái đang có.
const START = `
local s = redis.call('HGET', KEYS[1], 'startedAt')
local e = redis.call('HGET', KEYS[1], 'endedAt')
if (s and s >= ARGV[1]) or (e and e >= ARGV[1]) then return 0 end
redis.call('DEL', KEYS[1])
if ARGV[2] == '' then redis.call('HSET', KEYS[1], 'startedAt', ARGV[1])
else redis.call('HSET', KEYS[1], 'startedAt', ARGV[1], 'remaining', ARGV[2]) end
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`;

// KEYS: sản phẩm; ARGV: endedAt, ttl.
const END = `
local s = redis.call('HGET', KEYS[1], 'startedAt')
local e = redis.call('HGET', KEYS[1], 'endedAt')
if (s and s > ARGV[1]) or (e and e >= ARGV[1]) then return 0 end
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], 'endedAt', ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1`;

export type TakeResult =
  | { ok: true; held: boolean }
  | { ok: false; productId: string; remaining: number };

export class FlashGate {
  private readonly redis: RedisClient;
  private readonly log: Log;

  constructor(redis: RedisClient, log: Log) {
    this.redis = redis;
    this.log = log;
  }

  /**
   * Giữ suất cho một lần đặt hàng. `held`: lần gọi này vừa giữ suất (nơi gọi phải trả lại nếu không tạo được lần đặt
   * hàng). Redis lỗi thì cho qua.
   */
  async take(checkoutId: string, items: Array<{ productId: string; quantity: number }>): Promise<TakeResult> {
    const demand = new Map<string, number>();
    for (const item of items) demand.set(item.productId, (demand.get(item.productId) ?? 0) + item.quantity);
    const products = [...demand.keys()];
    try {
      const [status, index, remaining] = await this.redis.eval(TAKE, {
        keys: [holdKey(checkoutId), ...products.map(productKey)],
        arguments: [String(HOLD_TTL_SECONDS), ...products.map(id => String(demand.get(id)))],
      }) as number[];
      if (status === 0) return { ok: false, productId: products[index - 1], remaining: Math.max(0, remaining) };
      return { ok: true, held: status === 1 };
    } catch (error) {
      this.log.warn({ err: error instanceof Error ? error.message : error }, 'Không kiểm được suất flash sale, cho qua');
      return { ok: true, held: false };
    }
  }

  /** Trả lại suất (kho từ chối, hoặc không tạo được lần đặt hàng). Gọi nhiều lần cũng chỉ trả một lần. */
  async release(checkoutId: string) {
    await this.redis.eval(RELEASE, { keys: [holdKey(checkoutId)] });
  }

  /** Kho đã giữ hàng và trừ suất thật: bỏ hold, suất đã dùng. */
  async settle(checkoutId: string) {
    await this.redis.del(holdKey(checkoutId));
  }

  async started(productId: string, quota: number | null, startedAt: string) {
    await this.redis.eval(START, {
      keys: [productKey(productId)], arguments: [startedAt, quota === null ? '' : String(quota), String(SALE_TTL_SECONDS)],
    });
  }

  async ended(productId: string, endedAt: string) {
    await this.redis.eval(END, { keys: [productKey(productId)], arguments: [endedAt, String(TOMBSTONE_TTL_SECONDS)] });
  }

  /** Số suất cổng còn cho qua (null: không chặn). Dùng cho test và theo dõi. */
  async remaining(productId: string): Promise<number | null> {
    const value = await this.redis.hGet(productKey(productId), 'remaining');
    return value === null || value === undefined ? null : Number(value);
  }
}
