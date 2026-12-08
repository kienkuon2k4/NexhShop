import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import { CHANNEL } from '../src/data/repository.ts';
import type { EmailMessage, SendResult } from '../src/domain/email.ts';

const TEST_DATABASE_URL = process.env.TEST_NOTIFICATION_DATABASE_URL
  ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_notification_test';
await ensureDatabase(TEST_DATABASE_URL);
const config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL, webUrl: 'https://shop.test' };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const quiet = { info: () => {}, warn: () => {} };
const hub = new PgListener({ databaseUrl: TEST_DATABASE_URL, channel: CHANNEL, log: quiet }).start();

const sent: EmailMessage[] = [];
let sendResult: SendResult = { ok: true, providerId: 'p1' };
const sender = async (message: EmailMessage) => {
  sent.push(message);
  return sendResult;
};
const keySet = localKeySet({ keys: [] });
const app = await buildApp({ config, db, listener: hub, keySet, newsletterSender: sender });
const devApp = await buildApp({ config, db, listener: hub, keySet, newsletterSender: null });
const prodApp = await buildApp({ config: { ...config, env: 'production' }, db, listener: hub, keySet, newsletterSender: null });

after(async () => {
  await Promise.all([app.close(), devApp.close(), prodApp.close()]);
  await hub.close();
  await db.end();
});
beforeEach(async () => {
  await db.query('TRUNCATE notification.newsletter_subscribers');
  sent.length = 0;
  sendResult = { ok: true, providerId: 'p1' };
});

const post = (url: string, payload: object, target = app) => target.inject({ method: 'POST', url, payload });
const subscribe = (email = 'ban@test.vn', target = app) => post('/newsletter/subscribe', { email }, target);
const linkToken = (kind: 'confirm' | 'unsubscribe', message = sent.at(-1)) => {
  const match = message?.html.match(new RegExp(`/nhan-tin#${kind}=([A-Za-z0-9_-]{43})`));
  assert.ok(match, `email không có link ${kind}`);
  return match[1];
};
const statusOf = async (email: string) =>
  (await db.query<{ status: string }>(`SELECT status FROM notification.newsletter_subscribers WHERE email = $1`, [email])).rows[0]?.status;
/** Bỏ qua thời gian chờ giữa hai lần đăng ký. */
const skipCooldown = () => db.query(`UPDATE notification.newsletter_subscribers SET last_requested_at = now() - interval '2 minutes'`);

describe('đăng ký nhận tin', () => {
  test('gửi email xác nhận (có link xác nhận và link hủy) tới email đã chuẩn hóa; chưa xác nhận thì PENDING', async () => {
    const res = await subscribe('  Ban@Test.VN ');
    assert.equal(res.statusCode, 202);
    assert.equal(res.json().status, 'pending');
    assert.equal(res.json().devConfirmUrl, undefined);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'ban@test.vn');
    assert.match(sent[0].html, /https:\/\/shop\.test\/nhan-tin#confirm=/);
    linkToken('unsubscribe');
    assert.equal(await statusOf('ban@test.vn'), 'PENDING');
  });

  test('bấm link xác nhận: SUBSCRIBED; link chỉ dùng một lần', async () => {
    await subscribe();
    const token = linkToken('confirm');
    const res = await post('/newsletter/confirm', { token });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { status: 'subscribed', email: 'ban@test.vn' });
    assert.equal(await statusOf('ban@test.vn'), 'SUBSCRIBED');
    assert.equal((await post('/newsletter/confirm', { token })).statusCode, 400);
  });

  test('đã là người nhận: trả lời y hệt nhưng không gửi thêm email (không dò được ai đang nhận tin)', async () => {
    const fresh = await subscribe('moi@test.vn');
    await subscribe();
    await post('/newsletter/confirm', { token: linkToken('confirm') });
    await skipCooldown();
    sent.length = 0;
    const again = await subscribe();
    assert.equal(again.statusCode, 202);
    assert.deepEqual(again.json(), fresh.json());
    assert.equal(sent.length, 0);
  });

  test('mỗi email một yêu cầu mỗi phút; yêu cầu mới làm link xác nhận cũ hết hiệu lực', async () => {
    await subscribe();
    const first = linkToken('confirm');
    assert.equal((await subscribe()).statusCode, 429);
    assert.equal(sent.length, 1);
    await skipCooldown();
    await subscribe();
    const second = linkToken('confirm');
    assert.equal((await post('/newsletter/confirm', { token: first })).statusCode, 400);
    assert.equal((await post('/newsletter/confirm', { token: second })).statusCode, 200);
  });

  test('link xác nhận hết hạn sau 24 giờ', async () => {
    await subscribe();
    await db.query(`UPDATE notification.newsletter_subscribers SET confirm_expires_at = now() - interval '1 second'`);
    assert.equal((await post('/newsletter/confirm', { token: linkToken('confirm') })).statusCode, 400);
    assert.equal(await statusOf('ban@test.vn'), 'PENDING');
  });

  test('hủy đăng ký bằng link; bấm lại vẫn thành công; đăng ký lại cần xác nhận lại', async () => {
    await subscribe();
    const unsubscribeToken = linkToken('unsubscribe');
    await post('/newsletter/confirm', { token: linkToken('confirm') });

    const res = await post('/newsletter/unsubscribe', { token: unsubscribeToken });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { status: 'unsubscribed', email: 'ban@test.vn' });
    assert.equal((await post('/newsletter/unsubscribe', { token: unsubscribeToken })).statusCode, 200);
    assert.equal(await statusOf('ban@test.vn'), 'UNSUBSCRIBED');

    await skipCooldown();
    assert.equal((await subscribe()).statusCode, 202);
    assert.equal(sent.length, 2, 'gửi lại email xác nhận');
    assert.equal(await statusOf('ban@test.vn'), 'PENDING');
    assert.equal(linkToken('unsubscribe'), unsubscribeToken, 'link hủy cũ vẫn dùng được');
  });

  test('hủy khi chưa xác nhận: link xác nhận cũng hết hiệu lực', async () => {
    await subscribe();
    await post('/newsletter/unsubscribe', { token: linkToken('unsubscribe') });
    assert.equal((await post('/newsletter/confirm', { token: linkToken('confirm') })).statusCode, 400);
  });

  test('đầu vào sai: email không hợp lệ, token sai định dạng hoặc không tồn tại', async () => {
    assert.equal((await subscribe('khong-phai-email')).statusCode, 400);
    assert.equal((await post('/newsletter/subscribe', {})).statusCode, 400);
    assert.equal((await post('/newsletter/confirm', { token: 'ngan' })).statusCode, 400);
    const missing = await post('/newsletter/unsubscribe', { token: 'A'.repeat(43) });
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().error.code, 'INVALID_NEWSLETTER_TOKEN');
  });

  test('nhà cung cấp email lỗi: 503, không giữ thời gian chờ, thử lại được ngay', async () => {
    sendResult = { ok: false, retry: true, error: 'Resend 500' };
    const failed = await subscribe();
    assert.equal(failed.statusCode, 503);
    sendResult = { ok: true, providerId: 'p2' };
    assert.equal((await subscribe()).statusCode, 202);
    assert.equal((await post('/newsletter/confirm', { token: linkToken('confirm') })).statusCode, 200);
  });

  test('chưa cấu hình email: dev trả devConfirmUrl dùng được; production trả 503', async () => {
    const dev = await subscribe('dev@test.vn', devApp);
    assert.equal(dev.statusCode, 202);
    const url = dev.json().devConfirmUrl as string;
    assert.match(url, /^https:\/\/shop\.test\/nhan-tin#confirm=/);
    const token = url.split('#confirm=')[1];
    assert.equal((await post('/newsletter/confirm', { token })).statusCode, 200);

    const prod = await subscribe('prod@test.vn', prodApp);
    assert.equal(prod.statusCode, 503);
    assert.equal(await statusOf('prod@test.vn'), undefined);
  });

  test('nhiều yêu cầu cùng lúc cho một email: chỉ một email xác nhận được gửi', async () => {
    const results = await Promise.all([subscribe(), subscribe(), subscribe()]);
    assert.deepEqual(results.map(r => r.statusCode).sort(), [202, 429, 429]);
    assert.equal(sent.length, 1);
  });
});
