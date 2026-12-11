import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { ORDER_DELIVERED, ORDER_RETURN_APPROVED, type UserDto, type UserRole } from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { createProvider } from '../src/clients/provider.ts';
import { settlementHandlers } from '../src/domain/settlement.ts';

const TEST_DATABASE_URL = process.env.TEST_PAYMENT_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_payment_test';
await ensureDatabase(TEST_DATABASE_URL);
const config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const app = await buildApp({ config, db, provider: createProvider(config), keySet: localKeySet({ keys: [jwk] }) });
const handlers = settlementHandlers(7);

async function as(id: string, role: UserRole) {
  const user: UserDto = { id, email: `${id}@test.vn`, name: id, role, phone: null };
  const token = await new SignJWT(claimsFromUser(user)).setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  return { authorization: `Bearer ${token}` };
}

const deliver = (type: string, payload: object) => withTransaction(db, client =>
  handlers[type]({ id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'ordering', payload }, client));

const DAY = 86_400_000;
const delivered = (orderId: string, daysAgo: number, extra: object = {}) => deliver(ORDER_DELIVERED, {
  orderId, buyerId: 'buyer', productIds: ['p-a'],
  settlement: {
    sellerId: 'shop-a', shopName: 'Shop A', orderNumber: `NX-${orderId}`, total: 230_000, subtotal: 200_000,
    commissionRate: 8, paymentMethod: 'COD', deliveredAt: new Date(Date.now() - daysAgo * DAY).toISOString(), ...extra,
  },
});

beforeEach(async () => {
  await db.query(`TRUNCATE payment.ledger, payment.payouts CASCADE`);
});
after(async () => {
  await app.close();
  await db.end();
});

describe('quyết toán cho shop', () => {
  test('giao thành công: + tiền đơn − phí sàn, rút được sau thời gian giữ; sự kiện lặp không ghi hai lần', async () => {
    await delivered('o1', 10);
    await delivered('o1', 10);
    await delivered('o2', 1);
    // Sự kiện cũ không kèm số tiền: bỏ qua.
    await deliver(ORDER_DELIVERED, { orderId: 'o-old', buyerId: 'buyer', productIds: ['p-a'] });
    const seller = await as('shop-a', 'SELLER');
    const statement = (await app.inject({ method: 'GET', url: '/seller/payouts', headers: seller })).json();
    // Mỗi đơn: 230.000 − 8% × 200.000 = 214.000.
    assert.deepEqual(statement.balance, {
      sellerId: 'shop-a', shopName: 'Shop A', pending: 214_000, available: 214_000, inPayout: 0, paidOut: 0,
    });
    assert.deepEqual(statement.entries.map((e: { kind: string; amount: number }) => [e.kind, e.amount]).sort(),
      [['COMMISSION', -16_000], ['COMMISSION', -16_000], ['SALE', 230_000], ['SALE', 230_000]]);
    assert.equal((await app.inject({ method: 'GET', url: '/seller/payouts', headers: await as('buyer', 'CUSTOMER') })).statusCode, 403);
  });

  test('trả hàng: trừ tiền hoàn ngay, trả lại phí sàn phần hoàn', async () => {
    await delivered('o1', 10);
    const approved = { orderId: 'o1', returnId: 'rt-1', items: [{ productId: 'p-a', title: 'Nồi', quantity: 1 }],
      refund: { sellerId: 'shop-a', amount: 100_000, commissionRate: 8 } };
    await deliver(ORDER_RETURN_APPROVED, approved);
    await deliver(ORDER_RETURN_APPROVED, approved);
    const { balance } = (await app.inject({ method: 'GET', url: '/seller/payouts', headers: await as('shop-a', 'SELLER') })).json();
    assert.equal(balance.available, 214_000 - 100_000 + 8_000);
  });

  test('trả hàng ở đơn có mã giảm giá: trừ đúng tiền hoàn, trả phí sàn theo tiền hàng', async () => {
    await delivered('o1', 10);
    await deliver(ORDER_RETURN_APPROVED, { orderId: 'o1', returnId: 'rt-1', items: [{ productId: 'p-a', title: 'Nồi', quantity: 1 }],
      refund: { sellerId: 'shop-a', amount: 85_000, goodsAmount: 100_000, commissionRate: 8 } });
    const { balance } = (await app.inject({ method: 'GET', url: '/seller/payouts', headers: await as('shop-a', 'SELLER') })).json();
    assert.equal(balance.available, 214_000 - 85_000 + 8_000);
  });

  test('lập lệnh chi đúng số dư rút được, không lập trùng; chuyển khoản xong thì vào đã chi; hủy thì trả lại số dư', async () => {
    const admin = await as('admin', 'ADMIN');
    await delivered('o1', 10);
    await delivered('o2', 1);
    assert.equal((await app.inject({ method: 'POST', url: '/admin/payouts', headers: await as('shop-a', 'SELLER'), payload: { sellerId: 'shop-a' } })).statusCode, 403);
    const created = await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin, payload: { sellerId: 'shop-a' } });
    assert.equal(created.statusCode, 201);
    const { payout } = created.json();
    assert.equal(payout.amount, 214_000);
    assert.equal(payout.shopName, 'Shop A');
    // Số dư rút được đã nằm trong lệnh: không còn gì để lập lệnh khác.
    assert.equal((await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin, payload: { sellerId: 'shop-a' } })).json().error.code,
      'NOTHING_TO_PAY');

    const cancelled = await app.inject({ method: 'POST', url: `/admin/payouts/${payout.id}/cancel`, headers: admin });
    assert.equal(cancelled.json().payout.status, 'CANCELLED');
    const again = (await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin, payload: { sellerId: 'shop-a' } })).json().payout;
    assert.equal((await app.inject({ method: 'POST', url: `/admin/payouts/${again.id}/paid`, headers: admin, payload: { bankReference: '' } })).statusCode, 400);
    const paid = await app.inject({ method: 'POST', url: `/admin/payouts/${again.id}/paid`, headers: admin, payload: { bankReference: 'FT2634' } });
    assert.equal(paid.json().payout.status, 'PAID');
    assert.equal((await app.inject({ method: 'POST', url: `/admin/payouts/${again.id}/cancel`, headers: admin })).statusCode, 409);

    const overview = (await app.inject({ method: 'GET', url: '/admin/payouts', headers: admin })).json();
    assert.deepEqual(overview.balances, [{ sellerId: 'shop-a', shopName: 'Shop A', pending: 214_000, available: 0, inPayout: 0, paidOut: 214_000 }]);
    assert.deepEqual(overview.payouts.map((p: { status: string }) => p.status).sort(), ['CANCELLED', 'PAID']);
  });

  test('trả hàng sau khi đã chi: số dư âm, không lập lệnh chi được tới khi có doanh thu bù', async () => {
    const admin = await as('admin', 'ADMIN');
    await delivered('o1', 10);
    const { payout } = (await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin, payload: { sellerId: 'shop-a' } })).json();
    await app.inject({ method: 'POST', url: `/admin/payouts/${payout.id}/paid`, headers: admin, payload: { bankReference: 'FT1' } });
    await deliver(ORDER_RETURN_APPROVED, { orderId: 'o1', returnId: 'rt-9', items: [{ productId: 'p-a', title: 'Nồi', quantity: 2 }],
      refund: { sellerId: 'shop-a', amount: 200_000, commissionRate: 8 } });
    assert.equal((await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin, payload: { sellerId: 'shop-a' } })).json().error.code,
      'NOTHING_TO_PAY');
    const { balance } = (await app.inject({ method: 'GET', url: '/seller/payouts', headers: await as('shop-a', 'SELLER') })).json();
    assert.equal(balance.available, -184_000);
  });
});
