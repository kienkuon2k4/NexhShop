import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import {
  ORDER_REFUNDED, ORDER_REFUND_REQUIRED, PAYMENT_REFUND_REQUIRED, PAYMENT_REQUESTED, PAYMENT_SUCCEEDED, REFUND_ACCOUNT_NEEDED, type UserDto,
  type UserRole,
} from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { paymentHandlers, reconcileOnce } from '../src/events/handlers.ts';
import { createLinkSignature, dataSignature } from '../src/clients/payos.ts';
import { createProvider, type Provider, type RefundRequest, type RefundResult } from '../src/clients/provider.ts';
import { claimDueRefunds } from '../src/data/refunds.ts';
import { sendDueRefunds } from '../src/domain/refunds.ts';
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
  paymentHandlers(provider, config.autoRefundMax)[type]({ id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'ordering', payload }, client));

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
  await db.query(`TRUNCATE payment.transactions, payment.intents, payment.refunds, payment.refund_accounts, messaging.outbox, messaging.inbox CASCADE`);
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

describe('hoàn tiền', () => {
  const ACCOUNT = { bankBin: '970436', accountNumber: '0123 456 789', accountName: 'Nguyễn Văn Đức' };
  /** Cổng không tự hoàn được (vd. payOS chưa cấu hình chi hộ). */
  const manualOnly: Provider = { ...sandbox, refundsTo: [] };
  const refund = (extra: object = {}) => ({
    orderId: `ord-${randomUUID()}`, checkoutId: randomUUID(), orderNumber: 'NX-2026-000009', buyerId: 'buyer', paymentMethod: 'COD',
    amount: 130_000, reason: 'Trả hàng đã được duyệt.', ...extra,
  });
  const send = (provider: Provider = sandbox) => sendDueRefunds({ db, provider, log: silent });
  const row = async () => (await db.query(`SELECT * FROM payment.refunds`)).rows[0];
  /** Đến giờ thử lại ngay. */
  const due = () => db.query(`UPDATE payment.refunds SET next_attempt_at = now()`);
  const account = async (method: 'GET' | 'PUT' | 'DELETE', payload?: object, headers = buyer) =>
    app.inject({ method, url: '/payments/refund-account', headers, ...(payload ? { payload } : {}) });
  const resolve = async (ref: string, headers?: Record<string, string>) => app.inject({
    method: 'POST', url: `/admin/payments/issues/${encodeURIComponent(`refund:${ref}`)}/resolve`, headers: headers ?? await as('admin', 'ADMIN'),
  });

  test('hoàn tay: một khoản cho mỗi đơn; quản trị viên xử lý xong thì báo ordering một lần', async () => {
    const card = refund({ paymentMethod: 'CARD' });
    await deliver(manualOnly, ORDER_REFUND_REQUIRED, card);
    await deliver(manualOnly, ORDER_REFUND_REQUIRED, card);
    const [issue, ...rest] = await issues();
    assert.deepEqual(rest, []);
    assert.deepEqual([issue.id, issue.kind, issue.amount, issue.refund], [`refund:${card.orderId}`, 'REFUND_REQUIRED', 130_000,
      { state: 'MANUAL', account: null, error: null }]);
    assert.equal(await send(), 0);
    assert.equal((await resolve(card.orderId, buyer)).statusCode, 403);
    assert.deepEqual((await resolve(card.orderId)).json().issues, []);
    assert.equal((await resolve(card.orderId)).statusCode, 404);
    assert.deepEqual((await takeEvents()).map(event => [event.type, event.payload.orderId]), [[ORDER_REFUNDED, card.orderId]]);
    const { refunded } = (await app.inject({ method: 'GET', url: '/admin/payments/issues', headers: await as('admin', 'ADMIN') })).json();
    assert.deepEqual(refunded.map((item: { automatic: boolean; amount: number }) => [item.automatic, item.amount]), [[false, 130_000]]);
  });

  test('trả hàng: khoản riêng theo yêu cầu trả hàng, báo ordering kèm mã yêu cầu', async () => {
    const order = refund();
    const returnId = `rt-${randomUUID()}`;
    await deliver(sandbox, ORDER_REFUND_REQUIRED, order);
    await deliver(sandbox, ORDER_REFUND_REQUIRED, { ...order, returnId });
    await deliver(sandbox, ORDER_REFUND_REQUIRED, { ...order, returnId });
    assert.deepEqual((await issues()).map((issue: { id: string }) => issue.id).sort(), [`refund:${order.orderId}`, `refund:${returnId}`].sort());
    await takeEvents();
    assert.deepEqual((await resolve(returnId)).json().issues.map((issue: { id: string }) => issue.id), [`refund:${order.orderId}`]);
    const [event] = await takeEvents();
    assert.deepEqual([event.type, event.payload.orderId, event.payload.returnId], [ORDER_REFUNDED, order.orderId, returnId]);
  });

  test('thẻ: tự hoàn, báo ordering đúng một lần', async () => {
    const card = refund({ paymentMethod: 'CARD' });
    await deliver(sandbox, ORDER_REFUND_REQUIRED, card);
    assert.equal(await send(), 1);
    assert.equal(await send(), 0);
    assert.deepEqual((await takeEvents()).map(event => [event.type, event.payload.orderId]), [[ORDER_REFUNDED, card.orderId]]);
    assert.deepEqual(await issues(), []);
    const done = await row();
    assert.deepEqual([done.state, done.resolved_by], ['DONE', 'system']);
    assert.match(done.provider_ref, /^SBX-/);
  });

  test('hai bản service chạy cùng lúc chỉ hoàn mỗi khoản một lần', async () => {
    const sent: string[] = [];
    const provider: Provider = { ...sandbox, async refund(request) { sent.push(request.id); return sandbox.refund(request); } };
    for (let i = 0; i < 5; i += 1) await deliver(sandbox, ORDER_REFUND_REQUIRED, refund({ paymentMethod: 'CARD' }));
    await Promise.all([send(provider), send(provider)]);
    assert.equal(sent.length, 5);
    assert.equal(new Set(sent).size, 5);
    assert.equal((await takeEvents()).length, 5);
  });

  test('VietQR: hoàn về đúng tài khoản đã chuyển khoản, dù người mua đã lưu tài khoản khác', async () => {
    await account('PUT', ACCOUNT);
    const { checkoutId, orderCode } = await request();
    await bank(orderCode, 230_000);
    await takeEvents();
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund({ checkoutId, paymentMethod: 'VIETQR', amount: 230_000 }));
    let sent: RefundRequest | undefined;
    await send({ ...sandbox, async refund(input) { sent = input; return { state: 'DONE', reference: 'FT1' }; } });
    assert.deepEqual(sent!.account, { bankBin: '970422', accountNumber: '0912345678', accountName: 'NGUOI MUA' });
    assert.deepEqual([sent!.amount, sent!.description], [230_000, 'Hoan tien NX2026000009']);
    assert.equal((await row()).provider_ref, 'FT1');
  });

  test('COD: chờ người mua thêm tài khoản, thêm xong thì tự hoàn', async () => {
    const order = refund();
    await deliver(sandbox, ORDER_REFUND_REQUIRED, order);
    assert.deepEqual((await takeEvents()).map(event => [event.type, event.payload]), [[REFUND_ACCOUNT_NEEDED,
      { orderId: order.orderId, orderNumber: order.orderNumber, buyerId: 'buyer', amount: 130_000 }]]);
    assert.equal(await send(), 0);
    assert.deepEqual((await account('GET')).json(), { account: null, waiting: [{ orderNumber: order.orderNumber, amount: 130_000 }] });

    assert.deepEqual((await account('PUT', ACCOUNT)).json(),
      { account: { bankName: 'Vietcombank', accountNumber: '•••• 6789', accountName: 'NGUYEN VAN DUC' }, waiting: [] });
    let sent: RefundRequest | undefined;
    await send({ ...sandbox, async refund(input) { sent = input; return sandbox.refund(input); } });
    assert.deepEqual(sent!.account, { bankBin: '970436', accountNumber: '0123456789', accountName: 'NGUYEN VAN DUC' });
    assert.deepEqual((await takeEvents()).map(event => event.type), [ORDER_REFUNDED]);

    // Đã có tài khoản: lần sau hoàn luôn, không hỏi lại.
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund());
    assert.equal((await takeEvents()).length, 0);
    assert.equal(await send(), 1);
  });

  test('tài khoản nhận hoàn: kiểm dữ liệu, mỗi người một tài khoản, xóa được', async () => {
    for (const wrong of [{ bankBin: '999999' }, { accountNumber: '12' }, { accountNumber: "1' OR 1=1" }, { accountName: '123' }]) {
      assert.equal((await account('PUT', { ...ACCOUNT, ...wrong })).statusCode, 400, JSON.stringify(wrong));
    }
    assert.equal((await account('GET', undefined, {})).statusCode, 401);
    await account('PUT', ACCOUNT);
    await account('PUT', { ...ACCOUNT, bankBin: '970422' });
    assert.equal((await account('GET')).json().account.bankName, 'MB Bank');
    assert.equal((await account('GET', undefined, await as('other'))).json().account, null);
    assert.equal((await account('DELETE')).json().account, null);
  });

  test('khoản lớn hơn mức tự hoàn: quản trị viên hoàn tay, thấy tài khoản người mua', async () => {
    const big = refund({ amount: config.autoRefundMax + 1 });
    await deliver(sandbox, ORDER_REFUND_REQUIRED, big);
    await account('PUT', ACCOUNT);
    assert.equal(await send(), 0);
    const [issue] = await issues();
    assert.deepEqual(issue.refund, {
      state: 'MANUAL', error: null, account: { bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'NGUYEN VAN DUC' },
    });
    assert.equal((await resolve(big.orderId)).statusCode, 200);
  });

  test('cổng lỗi: thử lại cùng mã; đang hoàn thì không cho hoàn tay; hết lượt thì chuyển quản trị viên', async () => {
    const card = refund({ paymentMethod: 'CARD' });
    await deliver(sandbox, ORDER_REFUND_REQUIRED, card);
    assert.equal((await resolve(card.orderId)).statusCode, 409);
    const ids = new Set<string>();
    const down: Provider = { ...sandbox, async refund({ id }) { ids.add(id); throw new Error('mất kết nối'); } };
    await send(down);
    assert.equal(await send(down), 0, 'chưa đến giờ thử lại');
    assert.equal((await resolve(card.orderId)).statusCode, 409);
    for (let i = 0; i < 7; i += 1) {
      await due();
      await send(down);
    }
    assert.equal(ids.size, 1);
    const [issue] = await issues();
    assert.equal(issue.refund.state, 'MANUAL');
    assert.match(issue.refund.error, /kiểm tra ở cổng.*mất kết nối/);
    await due();
    assert.equal(await send(down), 0);
    assert.equal((await resolve(card.orderId)).statusCode, 200);
    assert.equal((await takeEvents()).length, 1);
  });

  test('cổng đang xử lý thì hỏi lại; cổng từ chối thì chuyển quản trị viên ngay', async () => {
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund({ paymentMethod: 'CARD' }));
    const answers: RefundResult[] = [{ state: 'PENDING' }, { state: 'FAILED', error: 'Sai số tài khoản.' }];
    const provider: Provider = { ...sandbox, refund: async () => answers.shift()! };
    await send(provider);
    assert.equal((await row()).state, 'SENDING');
    await due();
    await send(provider);
    const [issue] = await issues();
    assert.deepEqual([issue.refund.state, issue.refund.error], ['MANUAL', 'Sai số tài khoản.']);
    assert.equal((await takeEvents()).length, 0);
  });

  test('tiến trình chết sau khi gửi lệnh: bản khác làm tiếp khi hết thời gian giữ chỗ', async () => {
    await deliver(sandbox, ORDER_REFUND_REQUIRED, refund({ paymentMethod: 'CARD' }));
    await claimDueRefunds(db, 10, 60_000);
    assert.equal(await send(), 0);
    await due();
    assert.equal(await send(), 1);
    assert.equal((await row()).state, 'DONE');
  });

  test('payOS chi hộ: ký lệnh, hỏi lại theo mã trước khi tạo, không tạo lệnh thứ hai', async () => {
    const payouts: { id: string; approvalState: string; transactions: object[] }[] = [];
    const posts: { body: Record<string, unknown>; headers: Record<string, string> }[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      assert.match(String(url), /^https:\/\/payos\.test\/v1\/payouts/);
      if (init?.method !== 'POST') return Response.json({ code: '00', desc: 'ok', data: { payouts } });
      posts.push({ body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
      const payout = { id: 'po-1', approvalState: 'PROCESSING', transactions: [{ state: 'PROCESSING', reference: null, errorMessage: null }] };
      payouts.push(payout);
      return Response.json({ code: '00', desc: 'ok', data: payout });
    };
    const payout = { clientId: 'pc', apiKey: 'pk', checksumKey: 'ps', apiUrl: 'https://payos.test' };
    const payos = createProvider({ ...config, provider: 'payos', payout }, fetchImpl);
    assert.deepEqual(payos.refundsTo, ['BANK']);
    assert.deepEqual(createProvider({ ...config, provider: 'payos' }).refundsTo, []);

    await account('PUT', ACCOUNT);
    await deliver(payos, ORDER_REFUND_REQUIRED, refund());
    await send(payos);
    const [{ body, headers }] = posts;
    const { id } = await row();
    assert.deepEqual(body, {
      referenceId: id, amount: 130_000, description: 'Hoan tien NX2026000009', toBin: '970436', toAccountNumber: '0123456789',
    });
    assert.equal(headers['x-client-id'], 'pc');
    assert.equal(headers['x-idempotency-key'], id);
    assert.equal(headers['x-signature'], createHmac('sha256', 'ps').update(
      `amount=130000&description=Hoan%20tien%20NX2026000009&referenceId=${id}&toAccountNumber=0123456789&toBin=970436`).digest('hex'));

    await due();
    await send(payos);
    payouts[0]!.transactions = [{ state: 'SUCCEEDED', reference: 'FT99', errorMessage: null }];
    await due();
    await send(payos);
    assert.equal(posts.length, 1);
    const done = await row();
    assert.deepEqual([done.state, done.provider_ref], ['DONE', 'FT99']);
  });

  test('cấu hình chi hộ phải đủ ba khóa', () => {
    assert.throws(() => loadConfig({ PAYOS_PAYOUT_CLIENT_ID: 'a' }), /PAYOS_PAYOUT_API_KEY/);
    assert.equal(loadConfig({}).payout, null);
  });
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
