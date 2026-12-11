import { randomUUID } from 'node:crypto';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import {
  ORDER_STATUS_CHANGED,
  STOCK_REJECTED,
  STOCK_RESERVED,
  STOCK_RESTOCKED,
  priceCheckout,
  type AddressDto,
  type CheckoutRequestedPayload,
  type UserDto,
  type UserRole,
} from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase, withTransaction, type Db } from '@nextshop/platform/db';
import { serviceUnavailable } from '@nextshop/platform/http';
import type { AddressBook } from '../src/clients/addresses.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { FlashGate } from '../src/domain/flash-gate.ts';
import { sagaHandlers } from '../src/events/saga.ts';
import { createRedis } from '@nextshop/platform/redis';

// Test chạy với Postgres thật (npm run infra:up) trên database riêng. Identity và kho (core) được thay bằng bản giả.
const TEST_DATABASE_URL = process.env.TEST_ORDERING_DATABASE_URL
  ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_ordering_test';
// Redis thật, db riêng (core dùng db 1).
const TEST_REDIS_URL = process.env.TEST_ORDERING_REDIS_URL ?? 'redis://localhost:6379/2';

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;
export type Session = { id: string; user: UserDto; headers: Record<string, string> };
export type Emitted = { type: string; payload: Record<string, unknown> };

/** Sổ địa chỉ giả của identity. */
export class FakeAddressBook implements AddressBook {
  readonly addresses = new Map<string, AddressDto[]>();
  down = false;

  async findAddress(userId: string, addressId: string) {
    if (this.down) throw serviceUnavailable('tài khoản');
    return this.addresses.get(userId)?.find(address => address.id === addressId) ?? null;
  }

  add(userId: string): AddressDto {
    const address: AddressDto = {
      id: `addr-${randomUUID()}`, receiverName: `Người nhận ${userId}`, phone: '0988123456', addressLine: 'Số 1 Cầu Giấy',
      ward: 'Quan Hoa', district: 'Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
    };
    this.addresses.set(userId, [...(this.addresses.get(userId) ?? []), address]);
    return address;
  }
}

/** Danh mục giả mà kho giả dùng để tính giá. */
export const PRODUCTS: Record<string, {
  sellerId: string; shopName: string; title: string; price: number; variantPrices?: Record<string, number>;
}> = {
  'p-a': { sellerId: 'shop-a', shopName: 'Shop A', title: 'Nồi chiên', price: 100_000, variantPrices: { Lớn: 150_000 } },
  'p-b': { sellerId: 'shop-b', shopName: 'Shop B', title: 'Áo thun', price: 300_000 },
};

export async function createTestContext(options: { config?: Partial<Config> } = {}) {
  await ensureDatabase(TEST_DATABASE_URL);
  const config: Config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL, ...options.config };
  const db: Db = createDb(config.databaseUrl);
  await migrate(db);
  const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
  const addresses = new FakeAddressBook();
  const redis = await createRedis(TEST_REDIS_URL, { wait: true });
  const gate = new FlashGate(redis, { warn: () => {} });
  const app = await buildApp({ config, db, addresses, gate, keySet: localKeySet({ keys: [jwk] }) });
  const handlers = sagaHandlers({ paymentTimeoutMs: config.paymentTimeoutMs, gate });

  /**
   * Lấy (và xóa) các sự kiện ordering đã ghi vào outbox, theo thứ tự ghi. Mặc định bỏ order.status_changed (sự kiện
   * cho thông báo, có ở mọi thay đổi của đơn); `all: true` để lấy cả.
   */
  const takeEvents = async (options: { all?: boolean } = {}): Promise<Emitted[]> => {
    const { rows } = await db.query<{ envelope: Emitted & { occurredAt: string } }>(
      `DELETE FROM messaging.outbox RETURNING envelope`);
    return rows.map(row => row.envelope).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .filter(envelope => options.all || envelope.type !== ORDER_STATUS_CHANGED)
      .map(envelope => ({ type: envelope.type, payload: envelope.payload }));
  };

  /** Giao một sự kiện cho ordering như consumer RabbitMQ (handler trong transaction). */
  const deliver = (type: string, payload: object) => withTransaction(db, client => handlers[type]({
    id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'core', payload,
  }, client));

  /** Kho giả: trả lời yêu cầu giữ hàng bằng giá trong PRODUCTS (không voucher), hoặc từ chối. */
  const stockReply = async (request: CheckoutRequestedPayload, reject?: { code: string; message: string }) => {
    if (reject) return deliver(STOCK_REJECTED, { checkoutId: request.checkoutId, ...reject });
    const lines = request.items.map(item => {
      const product = PRODUCTS[item.productId];
      return { item, ...product, unitPrice: product.variantPrices?.[item.variant ?? ''] ?? product.price };
    });
    const pricing = priceCheckout(lines.map(line => ({ sellerId: line.sellerId, unitPrice: line.unitPrice, quantity: line.item.quantity })));
    return deliver(STOCK_RESERVED, {
      checkoutId: request.checkoutId,
      commissionRate: 8,
      shops: pricing.shops.map(shop => ({
        ...shop,
        shopName: lines.find(line => line.sellerId === shop.sellerId)!.shopName,
        voucherCode: null,
        lines: lines.filter(line => line.sellerId === shop.sellerId).map(line => ({
          productId: line.item.productId, title: line.title, image: null, variant: line.item.variant ?? null,
          unitPrice: line.unitPrice, quantity: line.item.quantity, product: { id: line.item.productId, title: line.title },
        })),
      })),
    });
  };

  const signIn = async (id: string, role: UserRole = 'CUSTOMER'): Promise<Session> => {
    const user: UserDto = { id, email: `${id}@test.vn`, name: `Tài khoản ${id}`, role, phone: null };
    const token = await new SignJWT(claimsFromUser(user))
      .setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
      .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m')
      .sign(privateKey);
    return { id, user, headers: { authorization: `Bearer ${token}` } };
  };

  return {
    app,
    db,
    config,
    addresses,
    gate,
    signIn,
    takeEvents,
    deliver,
    stockReply,
    restocked: (orderId: string, returnId: string, items: object[]) => deliver(STOCK_RESTOCKED, { orderId, returnId, items }),
    async reset() {
      await db.query(`TRUNCATE ordering.checkouts, ordering.orders, ordering.order_items, ordering.order_events,
        ordering.returns, ordering.return_items, messaging.outbox, messaging.inbox CASCADE`);
      addresses.addresses.clear();
      addresses.down = false;
      await redis.flushDb();
    },
    async close() {
      await app.close();
      await db.end();
      redis.destroy();
    },
  };
}
