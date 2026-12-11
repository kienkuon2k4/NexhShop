import { randomUUID } from 'node:crypto';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import {
  CHECKOUT_REQUESTED, STOCK_REJECTED, STOCK_RESERVED,
  type AddressDto,
  type StockRejectedPayload,
  type StockReservedPayload,
  type UserDto,
  type UserRole,
} from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { ensureDatabase } from '@nextshop/platform/db';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { createDb, migrate, withTransaction, type Db } from '../src/data/db.ts';
import { inventoryEventHandlers } from '../src/modules/inventory/repository.ts';
import { createRedis, type RedisClient } from '../src/data/redis.ts';
import { serviceUnavailable } from '../src/http/errors.ts';
import type { UserDirectory } from '../src/clients/users.ts';

// Test chạy với Postgres và Redis thật (npm run infra:up), trên DB và Redis db riêng để không đụng dữ liệu dev.
// Identity được thay bằng danh bạ trong bộ nhớ; người dùng của request là token ký bằng khóa tạm của test.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_test';
const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';

type AddressFields = Omit<AddressDto, 'id'>;

/** Bản giả của service identity: người dùng và sổ địa chỉ trong bộ nhớ. */
export class FakeUserDirectory implements UserDirectory {
  readonly users = new Map<string, UserDto>();
  readonly addresses = new Map<string, AddressDto[]>();
  /** Bật để giả lập identity không trả lời. */
  down = false;

  private check() {
    if (this.down) throw serviceUnavailable('tài khoản');
  }

  async findUsers(ids: string[]) {
    this.check();
    return new Map(ids.flatMap(id => (this.users.has(id) ? [[id, this.users.get(id)!] as const] : [])));
  }

  async findAddress(userId: string, addressId: string) {
    this.check();
    return this.addresses.get(userId)?.find(address => address.id === addressId) ?? null;
  }

  /** Thêm địa chỉ, trả về sổ địa chỉ của người dùng (giống API của identity). */
  async addAddress(userId: string, fields: AddressFields) {
    const list = this.addresses.get(userId) ?? [];
    list.push({ ...fields, id: `addr-${randomUUID()}` });
    this.addresses.set(userId, list);
    return list;
  }

  clear() {
    this.users.clear();
    this.addresses.clear();
    this.down = false;
  }
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;
export type Session = { id: string; user: UserDto; headers: Record<string, string> };
export type Emitted = { type: string; payload: Record<string, unknown> };

export async function createTestContext(options: { config?: Partial<Config>; aiReview?: boolean } = {}) {
  await ensureDatabase(TEST_DATABASE_URL);
  const config: Config = {
    ...loadConfig({ NODE_ENV: 'test' }),
    databaseUrl: TEST_DATABASE_URL,
    redisUrl: TEST_REDIS_URL,
    ...options.config,
  };
  const db: Db = createDb(config.databaseUrl);
  await migrate(db);
  const redis: RedisClient = await createRedis(config.redisUrl, { wait: true });
  const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
  const users = new FakeUserDirectory();
  const app = await buildApp({ config, db, redis, users, keySet: localKeySet({ keys: [jwk] }), aiReview: options.aiReview });

  /** Token như gateway gắn cho request của người dùng này. */
  const tokenFor = (user: UserDto) => new SignJWT(claimsFromUser(user))
    .setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(user.id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m')
    .sign(privateKey);

  /**
   * Giao một sự kiện cho kho của core như consumer RabbitMQ (handler trong transaction), trả về các sự kiện
   * core phát ra (lấy khỏi outbox). Thay cho service ordering trong test.
   */
  const deliver = (type: string, payload: object): Promise<Emitted[]> => withTransaction(db, async client => {
    const handler = inventoryEventHandlers[type];
    if (!handler) throw new Error(`Core không xử lý sự kiện ${type}`);
    // Chỉ trả các sự kiện do lần giao này phát ra (bỏ sự kiện cũ, vd. product.changed khi tạo sản phẩm).
    await client.query(`DELETE FROM messaging.outbox`);
    await handler({
      id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'test', payload,
    }, client);
    const { rows } = await client.query<{ envelope: Emitted }>(
      `DELETE FROM messaging.outbox RETURNING envelope, created_at`);
    return rows.map(row => ({ type: row.envelope.type, payload: row.envelope.payload }));
  });

  return {
    app,
    config,
    db,
    deliver,
    /** Người mua đặt hàng: trả về stock.reserved hoặc stock.rejected mà kho phát ra. */
    async reserve(buyerId: string, items: object[], extra: { voucherCode?: string; expectedTotal?: number; checkoutId?: string } = {}) {
      const emitted = await deliver(CHECKOUT_REQUESTED, {
        checkoutId: extra.checkoutId ?? randomUUID(), buyerId, items, requestedAt: new Date().toISOString(),
        ...(extra.voucherCode ? { voucherCode: extra.voucherCode.toUpperCase() } : {}),
        ...(extra.expectedTotal !== undefined ? { expectedTotal: extra.expectedTotal } : {}),
      });
      const reply = emitted.find(event => event.type === STOCK_RESERVED || event.type === STOCK_REJECTED);
      // Kiểu gộp cho tiện viết test: kiểm type trước khi đọc trường của từng loại.
      return reply as { type: string; payload: StockReservedPayload & StockRejectedPayload };
    },
    redis,
    users,
    tokenFor,
    /** Tạo tài khoản ở identity giả và trả về header đăng nhập của nó. */
    async signIn(id: string, role: UserRole = 'CUSTOMER', extra: Partial<UserDto> = {}): Promise<Session> {
      const user: UserDto = { id, email: `${id}@test.vn`, name: `Tài khoản ${id}`, role, phone: null, ...extra };
      users.users.set(id, user);
      return { id, user, headers: { authorization: `Bearer ${await tokenFor(user)}` } };
    },
    async reset() {
      await db.query(`TRUNCATE catalog.products,
        promotions.vouchers, promotions.flash_sale_requests, promotions.boosts, catalog.reservations, reviews.purchases,
        shops.shops, shops.applications, reviews.reviews, moderation.entries, shopping.carts, shopping.wishlist_items,
        messaging.outbox, messaging.inbox CASCADE`);
      await db.query(`UPDATE finance.settings SET commission_rate = 8`);
      await redis.flushDb();
      users.clear();
    },
    async close() {
      await app.close();
      await db.end();
      redis.destroy();
    },
  };
}
