import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { ORDER_STATUS_CHANGED, REFUND_ACCOUNT_NEEDED, REVIEW_CREATED, REVIEW_REPLIED, type OrderStatusChangedPayload, type UserDto } from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { createSender, sendDueEmails, type EmailMessage, type SendResult } from '../src/domain/email.ts';
import { notificationHandlers } from '../src/events/handlers.ts';
import { CHANNEL } from '../src/data/repository.ts';
import { draftsFor, emailHtml } from '../src/domain/templates.ts';

const TEST_DATABASE_URL = process.env.TEST_NOTIFICATION_DATABASE_URL
  ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_notification_test';
await ensureDatabase(TEST_DATABASE_URL);
const config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL, webUrl: 'https://shop.test' };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const quiet = { info: () => {}, warn: () => {} };
const hub = new PgListener({ databaseUrl: TEST_DATABASE_URL, channel: CHANNEL, log: quiet }).start();
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const app = await buildApp({ config, db, listener: hub, keySet: localKeySet({ keys: [jwk] }), heartbeatMs: 200 });
await app.listen({ host: '127.0.0.1', port: 0 });
const address = app.server.address();
const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
const handlers = notificationHandlers(config.webUrl);

async function as(id: string, expiresIn = '5m') {
  const user: UserDto = { id, email: `${id}@test.vn`, name: id, role: 'CUSTOMER', phone: null };
  const token = await new SignJWT(claimsFromUser(user)).setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime(expiresIn).sign(privateKey);
  return { authorization: `Bearer ${token}` };
}

const event = (overrides: Partial<OrderStatusChangedPayload> = {}): OrderStatusChangedPayload => ({
  orderId: 'o1', orderNumber: 'NX1001', buyerId: 'buyer', sellerId: 'shop', shopName: 'Shop A', type: 'STATUS_CHANGED',
  label: 'Đang giao', status: 'SHIPPED', actor: 'SELLER', total: 250_000, note: null, ...overrides,
});

const deliver = (payload: OrderStatusChangedPayload) => withTransaction(db, client => handlers[ORDER_STATUS_CHANGED]!(
  { id: randomUUID(), type: ORDER_STATUS_CHANGED, version: 1, occurredAt: new Date().toISOString(), producer: 'ordering', payload }, client));

/** Đọc luồng SSE, trả các sự kiện đã nhận (đọc đến khi `until` thỏa hoặc luồng đóng). */
async function readStream(response: Response, until: (events: { event: string; id?: string; data: string }[]) => boolean) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  const events: { event: string; id?: string; data: string }[] = [];
  let buffer = '';
  let ended = false;
  while (!until(events)) {
    const { value, done } = await reader.read();
    if (done) {
      ended = true;
      break;
    }
    buffer += value;
    let split: number;
    while ((split = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      const fields: Record<string, string> = {};
      for (const line of block.split('\n')) {
        const colon = line.indexOf(':');
        if (colon === 0) fields.comment = line.slice(1).trim();
        else if (colon > 0) fields[line.slice(0, colon)] = line.slice(colon + 1).trim();
      }
      if (fields.comment !== undefined) events.push({ event: 'comment', data: fields.comment });
      else if (fields.data !== undefined) events.push({ event: fields.event ?? 'message', id: fields.id, data: fields.data });
      else if (fields.retry) events.push({ event: 'retry', data: fields.retry });
    }
  }
  if (!ended) await reader.cancel();
  return { events, ended };
}

beforeEach(async () => {
  await db.query('TRUNCATE notification.emails, notification.notifications RESTART IDENTITY CASCADE');
});
after(async () => {
  await app.close();
  await hub.close();
  await db.end();
});

describe('mẫu thông báo', () => {
  test('không báo cho chính người thao tác; email chỉ ở các mốc quan trọng', () => {
    assert.deepEqual(draftsFor(event({ status: 'CANCELLED', actor: 'BUYER', note: 'Đổi ý' })).map(d => [d.userId, d.email]),
      [['shop', false]]);
    assert.deepEqual(draftsFor(event({ status: 'CANCELLED', actor: 'SELLER' })).map(d => d.userId), ['buyer']);
    assert.deepEqual(draftsFor(event({ status: 'CONFIRMED', label: 'Đã xác nhận' })).map(d => [d.userId, d.email]), [['buyer', false]]);
    assert.deepEqual(draftsFor(event({ type: 'CREATED', status: 'PENDING' })).map(d => d.userId), ['buyer', 'shop']);
    assert.deepEqual(draftsFor(event({ type: 'CREATED', status: 'AWAITING_PAYMENT' })).map(d => d.userId), ['buyer']);
    assert.deepEqual(draftsFor(event({ type: 'RESTOCKED' })), []);
  });

  test('vận đơn: báo đơn vị và mã, đang giao, giao thất bại (có email); người mua tự nhận thì báo shop', () => {
    const order = (stage: string, trackUrl: string | null = null): OrderStatusChangedPayload['order'] => ({
      items: [{ title: 'Áo', variant: null, quantity: 1, unitPrice: 220_000 }], subtotal: 220_000, shippingFee: 30_000, discount: 0,
      paymentMethod: 'COD', shipTo: 'An', paymentDueAt: null, shipment: { carrier: 'GHN', trackingCode: 'ABC123', trackUrl, stage },
    });
    const update = (stage: string, note: string | null = null) => draftsFor(event({ type: 'SHIPMENT_UPDATED', note, order: order(stage) }));
    const [handed] = draftsFor(event({ order: order('HANDED_OVER') }));
    assert.equal(handed.body, 'Giao bằng GHN, mã vận đơn ABC123.');
    assert.deepEqual(update('IN_TRANSIT'), []);
    assert.deepEqual(update('OUT_FOR_DELIVERY').map(d => [d.userId, d.email]), [['buyer', false]]);
    const [failed] = update('DELIVERY_FAILED', 'Không gọi được');
    assert.deepEqual([failed.userId, failed.email, failed.body], ['buyer', true, 'Lý do: Không gọi được. Shop A sẽ liên hệ để giao lại.']);
    assert.deepEqual(draftsFor(event({ status: 'DELIVERED', actor: 'BUYER' })).map(d => d.userId), ['shop']);
    assert.deepEqual(draftsFor(event({ status: 'DELIVERED', actor: 'SYSTEM' })).map(d => d.userId), ['buyer']);

    const payload = event({ order: order('HANDED_OVER', 'https://giao.test/?ma=1&x="2') });
    const html = emailHtml(handed, 'https://shop.test', payload);
    assert.ok(html.includes('GHN · ABC123') && html.includes('href="https://giao.test/?ma=1&amp;x=&quot;2"'));
  });

  test('email escape nội dung', () => {
    const html = emailHtml({ title: '<script>x</script>', body: 'a & "b"', link: '/x?a=1&b=2', role: 'buyer' }, 'https://shop.test');
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;') && html.includes('a &amp; &quot;b&quot;'));
    assert.ok(html.includes('href="https://shop.test/x?a=1&amp;b=2"'));
  });

  test('email kèm nội dung đơn: hàng, tiền, nơi nhận; email của shop không có địa chỉ người mua', () => {
    const order: OrderStatusChangedPayload['order'] = {
      items: [{ title: 'Áo <b>polo</b>', variant: 'Size M', quantity: 2, unitPrice: 120_000 }],
      subtotal: 240_000, shippingFee: 30_000, discount: 20_000, paymentMethod: 'VIETQR', shipTo: 'An, 0901234567, 1 Lê Lợi, Huế',
      paymentDueAt: '2026-12-11T09:30:00.000Z',
    };
    const payload = event({ type: 'CREATED', status: 'PENDING', order });
    const [buyer, seller] = draftsFor(payload).map(draft => emailHtml(draft, 'https://shop.test', payload));
    for (const html of [buyer, seller]) {
      assert.ok(html.includes('Áo &lt;b&gt;polo&lt;/b&gt;') && html.includes('Size M'));
      for (const amount of ['2 × 120.000₫', '240.000₫', '30.000₫', '-20.000₫', '250.000₫']) assert.ok(html.includes(amount), amount);
      assert.ok(html.includes('Chuyển khoản VietQR'));
      // Giờ Việt Nam.
      assert.match(html, /Hạn thanh toán:<\/span> 16:30/);
    }
    assert.ok(buyer.includes('Giao tới') && buyer.includes('0901234567'));
    assert.ok(!seller.includes('0901234567'));
    assert.ok(buyer.includes('href="https://shop.test/tai-khoan?tab=orders&amp;don=NX1001"'));
    assert.ok(seller.includes('href="https://shop.test/kenh-nguoi-ban?tab=orders&amp;don=NX1001"'));
    // Đơn không giảm giá, đã hết chờ thanh toán: không có các dòng đó.
    const plain = emailHtml(draftsFor(payload)[0], 'https://shop.test', { total: 270_000, order: { ...order, discount: 0, paymentDueAt: null } });
    assert.ok(!plain.includes('Giảm giá') && !plain.includes('Hạn thanh toán'));
  });
});

describe('hộp thông báo', () => {
  test('sự kiện đơn → thông báo đúng người, đếm chưa đọc, đánh dấu đã đọc', async () => {
    await deliver(event({ type: 'CREATED', status: 'PENDING', label: 'Đặt hàng' }));
    await deliver(event());
    const buyer = await as('buyer');
    const list = (await app.inject({ method: 'GET', url: '/notifications', headers: buyer })).json();
    assert.equal(list.unread, 2);
    assert.deepEqual(list.notifications.map((n: { title: string }) => n.title), ['Đơn #NX1001: Đang giao', 'Đặt hàng thành công #NX1001']);
    assert.equal(list.notifications[0].link, '/tai-khoan?tab=orders&don=NX1001');
    assert.equal(list.notifications[0].read, false);

    const shop = (await app.inject({ method: 'GET', url: '/notifications', headers: await as('shop') })).json();
    assert.deepEqual(shop.notifications.map((n: { title: string }) => n.title), ['Đơn mới #NX1001']);

    // Phân trang lùi theo id.
    const older = (await app.inject({ method: 'GET', url: `/notifications?before=${list.notifications[0].id}`, headers: buyer })).json();
    assert.deepEqual(older.notifications.map((n: { id: string }) => n.id), [list.notifications[1].id]);

    // Người khác không đánh dấu được thông báo của buyer.
    await app.inject({ method: 'POST', url: '/notifications/read', headers: await as('shop'), payload: { ids: [Number(list.notifications[0].id)] } });
    const one = await app.inject({ method: 'POST', url: '/notifications/read', headers: buyer, payload: { ids: [Number(list.notifications[0].id)] } });
    assert.deepEqual(one.json(), { unread: 1 });
    const all = await app.inject({ method: 'POST', url: '/notifications/read', headers: buyer, payload: {} });
    assert.deepEqual(all.json(), { unread: 0 });
    assert.equal((await app.inject({ method: 'GET', url: '/notifications' })).statusCode, 401);

    // Email chờ gửi: buyer 2 (đặt hàng, đang giao), shop 1 (đơn mới).
    const { rows } = await db.query(`SELECT user_id, status FROM notification.emails ORDER BY user_id`);
    assert.deepEqual(rows.map(row => [row.user_id, row.status]), [['buyer', 'PENDING'], ['buyer', 'PENDING'], ['shop', 'PENDING']]);
  });
});

test('khoản hoàn cần tài khoản: nhắc người mua thêm, email mở đúng trang hồ sơ', async () => {
  const payload = { orderId: 'o1', orderNumber: 'NX1001', buyerId: 'buyer', amount: 130_000 };
  await withTransaction(db, client => handlers[REFUND_ACCOUNT_NEEDED]!({
    id: randomUUID(), type: REFUND_ACCOUNT_NEEDED, version: 1, occurredAt: new Date().toISOString(), producer: 'payment', payload,
  }, client));
  const { rows: [email] } = await db.query(`SELECT * FROM notification.emails`);
  assert.equal(email.user_id, 'buyer');
  assert.match(email.subject, /NX1001/);
  assert.match(email.html, /130\.000₫/);
  assert.match(email.html, /\/tai-khoan\?tab=profile/);
});

test('đánh giá mới báo shop, câu trả lời báo người mua; nội dung dài được cắt, không gửi email', async () => {
  const send = (type: string, payload: object) => withTransaction(db, client => handlers[type]!({
    id: randomUUID(), type, version: 1, occurredAt: new Date().toISOString(), producer: 'core', payload,
  }, client));
  const ref = { reviewId: 'r1', productTitle: 'Nồi chiên', productSlug: 'noi-chien' };
  await send(REVIEW_CREATED, { ...ref, sellerId: 'shop', userName: 'An', rating: 2, comment: 'x'.repeat(500) });
  await send(REVIEW_REPLIED, { ...ref, buyerId: 'buyer', shopName: 'Shop A', reply: 'Cảm ơn bạn' });
  await send(REVIEW_REPLIED, { ...ref, productSlug: null, buyerId: 'buyer', shopName: 'Shop A', reply: 'Cảm ơn bạn' });
  const { rows } = await db.query(`SELECT user_id, title, body, link FROM notification.notifications ORDER BY id`);
  assert.deepEqual(rows.map(row => [row.user_id, row.title, row.link]), [
    ['shop', 'Đánh giá 2 sao: Nồi chiên', '/kenh-nguoi-ban?tab=reviews'],
    ['buyer', 'Shop A trả lời đánh giá của bạn', '/san-pham/noi-chien#danh-gia'],
    ['buyer', 'Shop A trả lời đánh giá của bạn', '/tai-khoan?tab=orders'],
  ]);
  assert.ok(rows[0].body.length < 200);
  assert.equal((await db.query('SELECT 1 FROM notification.emails')).rowCount, 0);
});

describe('luồng SSE', () => {
  test('thông báo mới đến ngay sau khi transaction commit (qua LISTEN/NOTIFY), kèm số chưa đọc', async () => {
    const response = await fetch(`${base}/notifications/stream`, { headers: await as('buyer') });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type')!, /^text\/event-stream/);
    assert.equal(response.headers.get('x-accel-buffering'), 'no');
    const reading = readStream(response, events => events.some(e => e.event === 'unread'));
    // Đợi kết nối đăng ký xong rồi mới phát sự kiện.
    await waitFor(() => hub.connections === 1);
    await deliver(event());
    const { events } = await reading;
    const notification = events.find(e => e.event === 'notification')!;
    assert.equal(JSON.parse(notification.data).title, 'Đơn #NX1001: Đang giao');
    assert.equal(notification.id, JSON.parse(notification.data).id);
    assert.deepEqual(JSON.parse(events.find(e => e.event === 'unread')!.data), { unread: 1 });
    assert.ok(events.some(e => e.event === 'retry'));
    await waitFor(() => hub.connections === 0);
  });

  test('nối lại với Last-Event-ID: nhận bù đúng các thông báo đã lỡ, không lặp', async () => {
    await deliver(event({ label: 'A' }));
    const { rows: [first] } = await db.query<{ id: number }>('SELECT max(id) AS id FROM notification.notifications');
    await deliver(event({ label: 'B' }));
    await deliver(event({ label: 'C' }));
    const response = await fetch(`${base}/notifications/stream`, { headers: { ...await as('buyer'), 'last-event-id': String(first!.id) } });
    const { events } = await readStream(response, list => list.some(e => e.event === 'unread'));
    assert.deepEqual(events.filter(e => e.event === 'notification').map(e => JSON.parse(e.data).title),
      ['Đơn #NX1001: B', 'Đơn #NX1001: C']);
  });

  test('có nhịp giữ kết nối; luồng tự đóng trước khi token hết hạn (client nối lại với token mới)', async () => {
    const started = Date.now();
    const response = await fetch(`${base}/notifications/stream`, { headers: await as('buyer', '3s') });
    const { events, ended } = await readStream(response, () => false);
    assert.ok(ended);
    assert.ok(events.some(e => e.event === 'comment' && e.data === 'ping'));
    // Token còn ~3 giây (exp làm tròn giây), luồng đóng sớm hơn 1 giây.
    assert.ok(Date.now() - started < 3000, `đóng sau ${Date.now() - started}ms`);
  });

  test('chưa đăng nhập: 401', async () => {
    const response = await fetch(`${base}/notifications/stream`);
    assert.equal(response.status, 401);
  });
});

describe('gửi email', () => {
  const identity = (emails: Record<string, string | null>) => (async (_method: string, _path: string, body: unknown) => ({
    // Đúng hợp đồng internalApi.usersLookup: người identity không biết (null ở đây) thì không có trong kết quả.
    users: (body as { ids: string[] }).ids.filter(id => emails[id]).map(id => ({
      id, email: emails[id], name: id, role: 'CUSTOMER', phone: null,
    })),
  })) as Parameters<typeof sendDueEmails>[0]['identity'];

  const statuses = async () => (await db.query(`
    SELECT user_id, status, to_email, attempts, last_error IS NOT NULL AS has_error FROM notification.emails ORDER BY user_id, created_at`)).rows;

  test('gửi tới email lấy từ identity; người không có email: SKIPPED', async () => {
    await deliver(event({ type: 'CREATED', status: 'PENDING' }));
    const sent: EmailMessage[] = [];
    const sender = async (message: EmailMessage): Promise<SendResult> => {
      sent.push(message);
      return { ok: true, providerId: `re_${sent.length}` };
    };
    assert.equal(await sendDueEmails({ db, sender, identity: identity({ buyer: 'buyer@test.vn' }), from: 'NextShop <a@b.vn>', log: quiet }), 2);
    assert.deepEqual(sent.map(m => [m.to, m.subject]), [['buyer@test.vn', 'Đặt hàng thành công #NX1001']]);
    assert.ok(sent[0]!.html.includes('https://shop.test/tai-khoan?tab=orders&amp;don=NX1001'));
    assert.deepEqual((await statuses()).map(r => [r.user_id, r.status, r.to_email]),
      [['buyer', 'SENT', 'buyer@test.vn'], ['shop', 'SKIPPED', null]]);
    // Không gửi lại.
    assert.equal(await sendDueEmails({ db, sender, identity: identity({ buyer: 'buyer@test.vn' }), from: 'x', log: quiet }), 0);
  });

  test('lỗi tạm thời: thử lại sau; lỗi vĩnh viễn: FAILED; chưa cấu hình nhà cung cấp: SKIPPED', async () => {
    await deliver(event({ type: 'CREATED', status: 'PENDING' }));
    let result: SendResult = { ok: false, retry: true, error: 'Resend 503' };
    const sender = async () => result;
    const users = identity({ buyer: 'buyer@test.vn', shop: 'shop@test.vn' });
    await sendDueEmails({ db, sender, identity: users, from: 'x', log: quiet });
    assert.deepEqual((await statuses()).map(r => [r.status, r.attempts, r.has_error]), [['PENDING', 1, true], ['PENDING', 1, true]]);
    // Chưa đến hạn thử lại.
    assert.equal(await sendDueEmails({ db, sender, identity: users, from: 'x', log: quiet }), 0);

    await db.query(`UPDATE notification.emails SET next_attempt_at = now()`);
    result = { ok: false, retry: false, error: 'Resend 422: invalid from' };
    await sendDueEmails({ db, sender, identity: users, from: 'x', log: quiet });
    assert.deepEqual((await statuses()).map(r => r.status), ['FAILED', 'FAILED']);

    await deliver(event());
    await sendDueEmails({ db, sender: null, identity: users, from: 'x', log: quiet });
    assert.deepEqual((await statuses()).map(r => r.status), ['FAILED', 'SKIPPED', 'FAILED']);
  });

  test('nơi gửi: có hộp thư thử thì chỉ người nhận được nêu rõ mới nhận email thật', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    let status = 200;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(status === 200 ? { id: 're_1', ID: 'mp_1' } : { Error: 'lỗi' }), { status });
    }) as unknown as typeof fetch;
    const message = (to: string): EmailMessage => ({ id: 'e1', from: 'NextShop <a@b.vn>', to, subject: 'S', html: '<p>H</p>' });
    const catcher = { mailCatcherUrl: 'http://mailpit:8025', resendApiKey: null, emailRealRecipients: [] };
    const make = (extra: object) => createSender({ ...catcher, ...extra }, fetchImpl)!;

    assert.equal(createSender({ ...catcher, mailCatcherUrl: null }), null);
    assert.deepEqual(await make({})(message('x@test.vn')), { ok: true, providerId: 'mp_1' });
    assert.deepEqual(calls.at(-1), { url: 'http://mailpit:8025/api/v1/send', body: {
      From: { Name: 'NextShop', Email: 'a@b.vn' }, To: [{ Email: 'x@test.vn' }], Subject: 'S', HTML: '<p>H</p>',
    } });

    const both = make({ resendApiKey: 'k', emailRealRecipients: ['toi@test.vn'] });
    await both(message('Toi@test.vn'));
    assert.equal(calls.at(-1)!.url, 'https://api.resend.com/emails');
    await both(message('customer@nextshop.vn'));
    assert.equal(calls.at(-1)!.url, 'http://mailpit:8025/api/v1/send');
    await make({ resendApiKey: 'k', mailCatcherUrl: null })(message('x@test.vn'));
    assert.equal(calls.at(-1)!.url, 'https://api.resend.com/emails');

    status = 500;
    assert.equal((await make({})(message('x@test.vn')) as { retry: boolean }).retry, true);
    status = 400;
    assert.deepEqual(await make({})(message('x@test.vn')), { ok: false, retry: false, error: 'Mailpit 400: lỗi' });
  });

  test('cấu hình hộp thư thử: bỏ trống là tắt; danh sách người nhận thật chuẩn hóa chữ thường', () => {
    const off = loadConfig({ NODE_ENV: 'test', MAIL_CATCHER_URL: '', EMAIL_REAL_RECIPIENTS: '' });
    assert.deepEqual([off.mailCatcherUrl, off.emailRealRecipients], [null, []]);
    const on = loadConfig({ NODE_ENV: 'test', MAIL_CATCHER_URL: 'http://mailpit:8025/', EMAIL_REAL_RECIPIENTS: ' A@test.vn, b@test.vn ,' });
    assert.deepEqual([on.mailCatcherUrl, on.emailRealRecipients], ['http://mailpit:8025', ['a@test.vn', 'b@test.vn']]);
  });

  test('identity không trả lời: email trở lại hàng chờ, không mất lượt thử', async () => {
    await deliver(event());
    const down = (async () => { throw new AppError(503, 'SERVICE_UNAVAILABLE', 'tài khoản'); }) as Parameters<typeof sendDueEmails>[0]['identity'];
    assert.equal(await sendDueEmails({ db, sender: async () => ({ ok: true, providerId: null }), identity: down, from: 'x', log: quiet }), 0);
    assert.deepEqual((await statuses()).map(r => [r.status, r.attempts]), [['PENDING', 0]]);
  });
});

async function waitFor(check: () => boolean, timeoutMs = 3000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Hết thời gian chờ');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
