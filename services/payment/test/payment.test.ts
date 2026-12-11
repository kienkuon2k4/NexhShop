import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import {
  ORDER_REFUNDED, ORDER_REFUND_REQUIRED, PAYMENT_REFUND_REQUIRED, PAYMENT_REQUESTED, PAYMENT_SUCCEEDED, type UserDto, type UserRole,
} from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { paymentHandlers, reconcileOnce } from '../src/events/handlers.ts';
import { createLinkSignature, dataSignature } from '../src/clients/payos.ts';
import { createProvider, type Provider } from '../src/clients/provider.ts';
import { crc16, buildVietQr } from '../src/domain/vietqr.ts';
import { handleWebhook, signedWebhook, vietnamTime } from '../src/http/webhook.ts';

// Postgres thật (npm run infra:up), database riêng cho test.
const TEST_DATABASE_URL = process.env.TEST_PAYMENT_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_payment_test';
await ensureDatabase(TEST_DATABASE_URL);
const config: Config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const keySet = localKeySet({ keys: [jwk] });
const sandbox = createProvider(config);
const app = await buildApp({ config, db, provider: sandbox, keySet });
const silent = { info: () => {}, warn: () => {}, error: () => {} };

async function as(id: string, role: UserRole = 'CUSTOMER') {
  const user: UserDto = { id, email: `${id}@test.vn`, name: id, role, phone: null };
  const token = await new SignJWT(claimsFromUser(user)).setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  return { authorization: `Bearer ${token}` };
}

const deliver = (provider: Provider, type: string, payload: object) => withTransaction(db, client =>
  paymentHandlers(provider)[type]({ id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'ordering', payload }, client));

/** Ordering báo lần đặt hàng VietQR cần thu `amount`, hạn sau `dueInMs`. */
async function request(provider: Provider = sandbox, amount = 230_000, dueInMs = 15 * 60_000) {
  const checkoutId = randomUUID();
  await deliver(provider, PAYMENT_REQUESTED, {
    checkoutId, buyerId: 'buyer', amount, dueAt: new Date(Date.now() + dueInMs).toISOString(), orderNumbers: ['NX-2026-000001'],
  });
  const { rows: [intent] } = await db.query(`SELECT * FROM payment.intents WHERE checkout_id = $1`, [checkoutId]);
  return { checkoutId, orderCode: Number(intent.order_code), description: intent.description as string };
}

const takeEvents = async () => (await db.query<{ envelope: { type: string; payload: Record<string, unknown> } }>(
  `DELETE FROM messaging.outbox RETURNING envelope`)).rows.map(row => row.envelope);

/** Ngân hàng báo có qua webhook (ký đúng như payOS). */
const bank = (orderCode: number, amount: number, extra: { reference?: string; at?: Date; description?: string } = {}) =>
  app.inject({
    method: 'POST', url: '/payments/webhook/payos',
    payload: signedWebhook(config.payos.checksumKey, {
      orderCode, amount, description: extra.description ?? `NS${orderCode}`, reference: extra.reference ?? `FT${randomUUID().slice(0, 8)}`,
      transactionDateTime: vietnamTime(extra.at ?? new Date()),
    }),
  });

const issues = async () => (await app.inject({ method: 'GET', url: '/admin/payments/issues', headers: await as('admin', 'ADMIN') })).json().issues;

let buyer: Record<string, string>;
before(async () => { buyer = await as('buyer'); });
beforeEach(async () => {
  await db.query(`TRUNCATE payment.transactions, payment.intents, payment.refunds, messaging.outbox, messaging.inbox CASCADE`);
});
after(async () => {
  await app.close();
  await db.end();
});

describe('VietQR và chữ ký', () => {
  test('CRC và chuỗi VietQR đúng chuẩn EMVCo', () => {
    assert.equal(crc16('123456789'), '29B1');
    const qr = buildVietQr({ bin: '970422', accountNumber: '0988888888', amount: 230000, description: 'NS100001' });
    assert.ok(qr.startsWith('000201010212'));
    assert.ok(qr.includes('0010A000000727'));
    assert.ok(qr.includes('0006970422'));
    assert.ok(qr.includes('5303704540623000058' + '02VN'));
    assert.ok(qr.includes('62120808NS100001'));
    assert.equal(qr.slice(-4), crc16(qr.slice(0, -4)));
  });

  test('chữ ký payOS: tạo link đúng 5 trường; dữ liệu webhook sắp xếp theo key, null thành chuỗi rỗng', () => {
    const input = { orderCode: 1, amount: 2000, description: 'NS1', returnUrl: 'https://a/r', cancelUrl: 'https://a/c', expiredAt: 1 };
    assert.equal(createLinkSignature(input, 'k'),
      createHmac('sha256', 'k').update('amount=2000&cancelUrl=https://a/c&description=NS1&orderCode=1&returnUrl=https://a/r').digest('hex'));
    assert.equal(dataSignature({ b: 2, a: null, c: 'x' }, 'k'), createHmac('sha256', 'k').update('a=&b=2&c=x').digest('hex'));
  });

  test('cấu hình: production không dùng sandbox; payOS cần đủ khóa', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /sandbox/);
    assert.equal(loadConfig({ NODE_ENV: 'production', PAYMENT_ALLOW_SANDBOX: 'true' }).provider, 'sandbox');
    assert.throws(() => loadConfig({ PAYMENT_PROVIDER: 'payos', PAYOS_CLIENT_ID: 'a' }), /PAYOS_API_KEY/);
  });
});

describe('hoàn tiền đơn bị hủy', () => {
  test('ghi một khoản cho mỗi đơn; quản trị viên xử lý xong thì báo ordering một lần', async () => {
    const orderId = `ord-${randomUUID()}`;
    const refund = {
      orderId, checkoutId: randomUUID(), orderNumber: 'NX-2026-000009', buyerId: 'buyer', paymentMethod: 'CARD', amount: 130_000,
      reason: 'Người mua hủy đơn đã thanh toán.',
    };
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund);
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund);
    const [issue, ...rest] = await issues();
    assert.deepEqual(rest, []);
    assert.deepEqual([issue.id, issue.kind, issue.amount], [`refund:${orderId}`, 'REFUND_REQUIRED', 130_000]);

    const url = `/admin/payments/issues/${encodeURIComponent(issue.id)}/resolve`;
    assert.equal((await app.inject({ method: 'POST', url, headers: buyer })).statusCode, 403);
    const headers = await as('admin', 'ADMIN');
    assert.deepEqual((await app.inject({ method: 'POST', url, headers })).json().issues, []);
    assert.equal((await app.inject({ method: 'POST', url, headers })).statusCode, 404);
    const events = await takeEvents();
    assert.deepEqual(events.map(event => [event.type, event.payload.orderId]), [[ORDER_REFUNDED, orderId]]);
  });
});

test('hoàn tiền trả hàng: khoản riêng theo yêu cầu trả hàng, báo ordering kèm mã yêu cầu', async () => {
  const refund = {
    orderId: `ord-${randomUUID()}`, checkoutId: randomUUID(), orderNumber: 'NX-2026-000010', buyerId: 'buyer', paymentMethod: 'COD',
    amount: 100_000, reason: 'Trả hàng đã được duyệt.',
  };
  const returnId = `rt-${randomUUID()}`;
  await deliver(sandbox, ORDER_REFUND_REQUIRED, refund);
  await deliver(sandbox, ORDER_REFUND_REQUIRED, { ...refund, returnId });
  await deliver(sandbox, ORDER_REFUND_REQUIRED, { ...refund, returnId });
  assert.deepEqual((await issues()).map((issue: { id: string }) => issue.id).sort(), [`refund:${refund.orderId}`, `refund:${returnId}`].sort());
  const resolved = await app.inject({
    method: 'POST', url: `/admin/payments/issues/${encodeURIComponent(`refund:${returnId}`)}/resolve`, headers: await as('admin', 'ADMIN'),
  });
  assert.deepEqual(resolved.json().issues.map((issue: { id: string }) => issue.id), [`refund:${refund.orderId}`]);
  const [event] = await takeEvents();
  assert.deepEqual([event.type, event.payload.orderId, event.payload.returnId], [ORDER_REFUNDED, refund.orderId, returnId]);
});

describe('thu tiền chuyển khoản', () => {
  test('tạo thông tin chuyển khoản, chỉ người mua xem được; ngân hàng báo có thì báo ordering đúng một lần', async () => {
    const { checkoutId, orderCode, description } = await request();
    await deliver(sandbox, PAYMENT_REQUESTED, {
      checkoutId, buyerId: 'buyer', amount: 999, dueAt: new Date().toISOString(), orderNumbers: ['x'],
    });
    const view = await app.inject({ method: 'GET', url: `/payments/checkouts/${checkoutId}`, headers: buyer });
    assert.equal(view.statusCode, 200);
    const { payment } = view.json();
    assert.equal(payment.amount, 230_000);
    assert.equal(payment.status, 'PENDING');
    assert.equal(payment.description, description);
    assert.match(description, /^NS\d{6,7}$/);
    assert.equal(payment.sandbox, true);
    assert.equal(payment.qrImageUrl, `/api/v1/payments/checkouts/${checkoutId}/qr.svg`);
    assert.equal((await app.inject({ method: 'GET', url: `/payments/checkouts/${checkoutId}`, headers: await as('other') })).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: `/payments/checkouts/${checkoutId}` })).statusCode, 401);
    const qr = await app.inject({ method: 'GET', url: `/payments/checkouts/${checkoutId}/qr.svg`, headers: buyer });
    assert.equal(qr.headers['content-type'], 'image/svg+xml');
    assert.match(qr.body, /^<svg/);

    const reference = 'FT26340001';
    assert.equal((await bank(orderCode, 230_000, { reference })).statusCode, 200);
    assert.equal((await bank(orderCode, 230_000, { reference })).statusCode, 200);
    const events = await takeEvents();
    assert.deepEqual(events.map(event => event.type), [PAYMENT_SUCCEEDED]);
    assert.deepEqual({ ...events[0].payload, paidAt: undefined },
      { checkoutId, amount: 230_000, provider: 'sandbox', reference, paidAt: undefined });
    assert.equal((await app.inject({ method: 'GET', url: `/payments/checkouts/${checkoutId}`, headers: buyer })).json().payment.status, 'PAID');
    assert.deepEqual(await issues(), []);
  });

  test('chữ ký sai bị từ chối, không ghi gì', async () => {
    const { orderCode } = await request();
    const forged = signedWebhook('khoa-sai', {
      orderCode, amount: 230_000, description: `NS${orderCode}`, reference: 'FT1', transactionDateTime: vietnamTime(new Date()),
    });
    const res = await app.inject({ method: 'POST', url: '/payments/webhook/payos', payload: forged });
    assert.equal(res.statusCode, 400);
    const tampered = signedWebhook(config.payos.checksumKey, {
      orderCode, amount: 1000, description: `NS${orderCode}`, reference: 'FT2', transactionDateTime: vietnamTime(new Date()),
    });
    tampered.data.amount = 230_000;
    assert.equal((await app.inject({ method: 'POST', url: '/payments/webhook/payos', payload: tampered })).statusCode, 400);
    assert.equal((await db.query(`SELECT 1 FROM payment.transactions`)).rowCount, 0);
  });

  test('chuyển nhiều lần: đủ tiền mới xác nhận; chuyển thừa thành khoản cần xử lý', async () => {
    const { orderCode } = await request();
    await bank(orderCode, 100_000);
    assert.equal((await takeEvents()).length, 0);
    await bank(orderCode, 130_000);
    assert.deepEqual((await takeEvents()).map(event => event.payload.amount), [230_000]);
    await bank(orderCode, 50_000);
    const [extra] = await issues();
    assert.equal(extra.kind, 'OVERPAID');
    assert.equal(extra.amount, 50_000);
  });

  test('khớp theo nội dung chuyển khoản khi không có mã đơn; không khớp thì chờ quản trị viên', async () => {
    const { orderCode } = await request();
    await bank(0, 230_000, { description: `CT DEN:123 NS ${orderCode} THANH TOAN` });
    assert.equal((await takeEvents()).length, 1);
    await bank(0, 77_000, { description: 'chuyen tien nham' });
    const list = await issues();
    assert.deepEqual(list.map((issue: { kind: string }) => issue.kind), ['UNMATCHED']);
    const admin = await as('admin', 'ADMIN');
    assert.equal((await app.inject({ method: 'POST', url: `/admin/payments/issues/${list[0].id}/resolve`, headers: buyer })).statusCode, 403);
    const resolved = await app.inject({ method: 'POST', url: `/admin/payments/issues/${list[0].id}/resolve`, headers: admin });
    assert.deepEqual(resolved.json().issues, []);
  });

  test('tiền về sau hạn, hoặc ordering báo đơn đã hủy: cần hoàn tiền', async () => {
    const late = await request(sandbox, 230_000, 1000);
    await bank(late.orderCode, 230_000, { at: new Date(Date.now() + 60_000) });
    assert.equal((await takeEvents()).length, 0);
    const cancelled = await request();
    await deliver(sandbox, PAYMENT_REFUND_REQUIRED, { checkoutId: cancelled.checkoutId, reason: 'Đơn đã hủy' });
    const kinds = (await issues()).map((issue: { kind: string; checkoutId: string }) => [issue.kind, issue.checkoutId]);
    assert.deepEqual(kinds.sort(), [['REFUND_REQUIRED', cancelled.checkoutId], ['REFUND_REQUIRED', late.checkoutId]].sort());
  });

  test('sandbox: người mua giả lập chuyển khoản đi đúng đường webhook', async () => {
    const { checkoutId } = await request();
    const res = await app.inject({ method: 'POST', url: `/payments/sandbox/checkouts/${checkoutId}/pay`, headers: buyer });
    assert.equal(res.json().payment.status, 'PAID');
    assert.equal((await db.query(`SELECT 1 FROM payment.transactions WHERE outcome = 'APPLIED'`)).rowCount, 1);
    assert.equal((await app.inject({ method: 'POST', url: `/payments/sandbox/checkouts/${checkoutId}/pay`, headers: await as('x') })).statusCode, 404);
  });
});

describe('payOS và đối soát', () => {
  /** payOS giả: tạo link, trả trạng thái theo `paid`, ghi lại các lần gọi. */
  function fakePayos() {
    const calls: Array<{ url: string; body: Record<string, unknown> | null; headers: Record<string, string> }> = [];
    const paid = new Map<number, number>();
    const fetchImpl: typeof fetch = async (url, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url: String(url), body, headers: init?.headers as Record<string, string> });
      const code = Number(/payment-requests\/?(\d+)?/.exec(String(url))?.[1] ?? body?.orderCode);
      const data = String(url).endsWith('/payment-requests')
        ? { bin: '970418', accountNumber: 'V3CAS123', accountName: 'NEXTSHOP', qrCode: '000201...', checkoutUrl: `https://pay.payos.vn/web/${code}`, paymentLinkId: `pl-${code}` }
        : { status: paid.has(code) ? 'PAID' : 'PENDING', amount: 230_000, amountPaid: paid.get(code) ?? 0 };
      return new Response(JSON.stringify({ code: '00', desc: 'success', data }));
    };
    const provider = createProvider({
      ...config, provider: 'payos', payos: { clientId: 'cid', apiKey: 'key', checksumKey: 'ck', apiUrl: 'https://payos.test' },
    }, fetchImpl);
    return { calls, paid, provider };
  }

  test('tạo link payOS có chữ ký và hạn; lỡ webhook thì đối soát vẫn ghi nhận, webhook đến sau không tính hai lần', async () => {
    const payos = fakePayos();
    const { checkoutId, orderCode } = await request(payos.provider);
    const [create] = payos.calls;
    assert.equal(create.url, 'https://payos.test/v2/payment-requests');
    assert.equal(create.headers['x-client-id'], 'cid');
    assert.equal(create.body!.signature, createLinkSignature(create.body as never, 'ck'));
    assert.equal(typeof create.body!.expiredAt, 'number');
    const { rows: [intent] } = await db.query(`SELECT * FROM payment.intents WHERE checkout_id = $1`, [checkoutId]);
    assert.equal(intent.checkout_url, `https://pay.payos.vn/web/${orderCode}`);

    // Chưa đủ lâu thì chưa hỏi; sau 1 phút hỏi lại cổng.
    payos.paid.set(orderCode, 230_000);
    assert.deepEqual(await reconcileOnce(db, payos.provider, silent), { paid: 0, expired: 0 });
    assert.deepEqual(await reconcileOnce(db, payos.provider, silent, new Date(Date.now() + 61_000)), { paid: 1, expired: 0 });
    assert.deepEqual((await takeEvents()).map(event => event.type), [PAYMENT_SUCCEEDED]);

    const app2 = await buildApp({ config, db, provider: payos.provider, keySet });
    const late = await app2.inject({
      method: 'POST', url: '/payments/webhook/payos',
      payload: signedWebhook('ck', { orderCode, amount: 230_000, description: `NS${orderCode}`, reference: 'FT7', transactionDateTime: vietnamTime(new Date()) }),
    });
    assert.equal(late.statusCode, 200);
    await app2.close();
    assert.equal((await takeEvents()).length, 0);
    assert.deepEqual(await issues(), []);
  });

  test('quá hạn (cộng thời gian chờ ngân hàng báo chậm) thì hết hạn và hủy link ở cổng', async () => {
    const payos = fakePayos();
    const { checkoutId, orderCode } = await request(payos.provider, 230_000, 1000);
    assert.equal((await reconcileOnce(db, payos.provider, silent, new Date(Date.now() + 60_000))).expired, 0);
    assert.equal((await reconcileOnce(db, payos.provider, silent, new Date(Date.now() + 200_000))).expired, 1);
    assert.ok(payos.calls.some(call => call.url === `https://payos.test/v2/payment-requests/${orderCode}/cancel`));
    const { rows: [intent] } = await db.query(`SELECT status FROM payment.intents WHERE checkout_id = $1`, [checkoutId]);
    assert.equal(intent.status, 'EXPIRED');
  });

  test('webhook thử của payOS (mã đơn không tồn tại) được nhận, ghi là không khớp', async () => {
    const res = await handleWebhook(db, sandbox, signedWebhook(config.payos.checksumKey, {
      orderCode: 123, amount: 3000, description: 'VQRIO123', reference: 'TF230204212323', transactionDateTime: '2023-02-04 18:25:00',
    }));
    assert.equal(res?.outcome, 'UNMATCHED');
    const [issue] = await issues();
    assert.equal(issue.occurredAt, '2023-02-04T11:25:00.000Z');
  });
});
