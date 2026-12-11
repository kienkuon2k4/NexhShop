import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRedis, type RedisClient } from '@nextshop/platform/redis';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';

// Service phía sau là server giả ghi lại request nhận được; Redis thật (db 2) cho giới hạn tần suất.
const TEST_REDIS_URL = process.env.TEST_GATEWAY_REDIS_URL ?? 'redis://localhost:6379/2';
const INTERNAL_KEY = 'test-internal-key';

type Seen = { url: string; headers: Record<string, unknown>; body: string };

async function fakeService(name: string, setup: (app: FastifyInstance, seen: Seen[]) => void = () => {}) {
  const app = Fastify();
  const seen: Seen[] = [];
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'string' }, (_request, body, done) => done(null, body));
  app.get('/health', async () => ({ status: 'ok' }));
  setup(app, seen);
  app.all('/*', async request => {
    seen.push({ url: request.url, headers: request.headers, body: (request.body as string) ?? '' });
    return { service: name, url: request.url };
  });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  return { app, seen, url: address };
}

/** Địa chỉ không có ai nghe: giả lập service đang tắt. */
async function deadUrl() {
  const app = Fastify();
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  await app.close();
  return address;
}

describe('gateway', () => {
  let identity: Awaited<ReturnType<typeof fakeService>>;
  let core: Awaited<ReturnType<typeof fakeService>>;
  let ordering: Awaited<ReturnType<typeof fakeService>>;
  let search: Awaited<ReturnType<typeof fakeService>>;
  let media: Awaited<ReturnType<typeof fakeService>>;
  let payment: Awaited<ReturnType<typeof fakeService>>;
  let notification: Awaited<ReturnType<typeof fakeService>>;
  let chat: Awaited<ReturnType<typeof fakeService>>;
  let redis: RedisClient;
  let exchanges: string[];
  const gateways: FastifyInstance[] = [];

  const gateway = async (overrides: Partial<Config> = {}) => {
    const config: Config = {
      ...loadConfig({ NODE_ENV: 'test' }),
      identityUrl: identity.url,
      coreUrl: core.url,
      orderingUrl: ordering.url,
      searchUrl: search.url,
      mediaUrl: media.url,
      paymentUrl: payment.url,
      notificationUrl: notification.url,
      chatUrl: chat.url,
      redisUrl: TEST_REDIS_URL,
      internalApiKey: INTERNAL_KEY,
      trustProxy: false,
      ...overrides,
    };
    const app = await buildApp({ config, redis });
    gateways.push(app);
    return app;
  };

  before(async () => {
    identity = await fakeService('identity', app => {
      app.post('/internal/session-token', async (request, reply) => {
        if (request.headers['x-internal-key'] !== INTERNAL_KEY) return reply.status(404).send({});
        const { sessionToken } = JSON.parse(request.body as string) as { sessionToken: string };
        exchanges.push(sessionToken);
        if (!sessionToken.startsWith('good')) {
          return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Bạn cần đăng nhập.' } });
        }
        return { token: `jwt-for-${sessionToken}`, expiresIn: 60 };
      });
      app.post('/auth/logout', async (_request, reply) => {
        reply.header('set-cookie', 'nextshop_session=; Max-Age=0; Path=/; HttpOnly');
        return reply.status(204).send();
      });
    });
    core = await fakeService('core', (app, seen) => {
      app.get('/me/private', async (request, reply) => {
        seen.push({ url: request.url, headers: request.headers, body: '' });
        if (!request.headers.authorization) {
          return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Bạn cần đăng nhập.' } });
        }
        return { service: 'core', url: request.url };
      });
    });
    ordering = await fakeService('ordering');
    search = await fakeService('search');
    media = await fakeService('media');
    payment = await fakeService('payment');
    notification = await fakeService('notification', app => {
      // Luồng SSE giả: 6 nhịp cách nhau 150ms (tổng lâu hơn timeout upstream của test), rồi đóng.
      app.get('/notifications/live', (_request, reply) => {
        reply.hijack();
        reply.raw.writeHead(200, { 'content-type': 'text/event-stream' });
        let count = 0;
        const timer = setInterval(() => {
          reply.raw.write(`data: ${++count}\n\n`);
          if (count === 6) {
            clearInterval(timer);
            reply.raw.end();
          }
        }, 150);
      });
    });
    chat = await fakeService('chat');
    redis = await createRedis(TEST_REDIS_URL, { wait: true });
  });

  beforeEach(async () => {
    identity.seen.length = 0;
    core.seen.length = 0;
    ordering.seen.length = 0;
    search.seen.length = 0;
    media.seen.length = 0;
    payment.seen.length = 0;
    notification.seen.length = 0;
    chat.seen.length = 0;
    exchanges = [];
    await redis.flushDb();
  });

  after(async () => {
    for (const app of gateways) await app.close();
    await identity.app.close();
    await core.app.close();
    await ordering.app.close();
    await search.app.close();
    await media.app.close();
    await payment.app.close();
    await notification.app.close();
    await chat.app.close();
    redis.destroy();
  });

  test('SSE đi qua gateway theo từng nhịp; có nhịp đều thì không bị cắt bởi timeout upstream', async () => {
    const app = await gateway({ upstreamTimeoutMs: 400 });
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const started = Date.now();
    const response = await fetch(`${address}/notifications/live`);
    assert.equal(response.headers.get('content-type'), 'text/event-stream');
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    const first = await reader.read();
    // Nhịp đầu tới ngay, không đợi cả luồng.
    assert.equal(first.value, 'data: 1\n\n');
    assert.ok(Date.now() - started < 600);
    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) rest += chunk.value;
    assert.ok(rest.endsWith('data: 6\n\n'));
    assert.ok(Date.now() - started > 800);
  });

  test('định tuyến theo đường dẫn: tài khoản về identity, còn lại về core', async () => {
    const app = await gateway();
    const cases: Array<[string, string]> = [
      ['/auth/login', 'identity'],
      ['/auth/google/start?next=/', 'identity'],
      ['/me', 'identity'],
      ['/me/addresses/abc/default', 'identity'],
      ['/me/password', 'identity'],
      ['/me/email', 'identity'],
      ['/auth/email/confirm', 'identity'],
      ['/me/cart/merge', 'core'],
      ['/me/wishlist/p-1', 'core'],
      ['/newsletter/subscribe', 'notification'],
      ['/me/passwordX', 'core'],
      ['/.well-known/jwks.json', 'identity'],
      ['/me/orders', 'ordering'],
      ['/me/orders/ord-1/cancel', 'ordering'],
      ['/me/checkouts/abc', 'ordering'],
      ['/orders/checkout', 'ordering'],
      ['/seller/orders?x=1', 'ordering'],
      ['/seller/returns/rt-1/resolve', 'ordering'],
      ['/admin/orders', 'ordering'],
      ['/search?q=n%E1%BB%93i', 'search'],
      ['/searchx', 'core'],
      ['/media/files/x/thumb.webp', 'media'],
      ['/payments/checkouts/x', 'payment'],
      ['/admin/payments', 'payment'],
      ['/seller/payouts', 'payment'],
      ['/admin/payouts/x/paid', 'payment'],
      ['/notifications/stream', 'notification'],
      ['/chats', 'chat'],
      ['/chats/shops/s1/messages', 'chat'],
      ['/chatsx', 'core'],
      ['/support/stream', 'chat'],
      ['/admin/support/conversations/u1/read', 'chat'],
      ['/supportx', 'core'],
      ['/seller/vouchers', 'core'],
      ['/admin/shops', 'core'],
      ['/me/shop', 'core'],
      ['/authors', 'core'],
      ['/catalog/products?page=2', 'core'],
    ];
    for (const [url, service] of cases) {
      const response = await app.inject({ method: 'GET', url });
      assert.equal(response.statusCode, 200, url);
      assert.deepEqual(response.json(), { service, url }, url);
    }
  });

  test('/internal/* không mở ra ngoài, kể cả khi mã hóa đường dẫn', async () => {
    const app = await gateway();
    for (const url of ['/internal/session-token', '/%69nternal/session-token', '/internal']) {
      const response = await app.inject({ method: 'POST', url, payload: { sessionToken: 'good-1' } });
      assert.equal(response.statusCode, 404, url);
    }
    // Đoạn `..` (nếu client không tự chuẩn hóa) cũng bị chặn.
    for (const url of ['/auth/../internal/users/lookup', '/auth/%2e%2e/internal/users/lookup']) {
      const dotted = await app.inject({ method: 'GET', url });
      assert.ok([400, 404].includes(dotted.statusCode), url);
    }
    assert.equal(identity.seen.length + core.seen.length + exchanges.length, 0);
  });

  test('request tới core: đổi cookie phiên lấy Bearer, bỏ cookie và header giả mạo', async () => {
    const app = await gateway();
    const response = await app.inject({
      method: 'POST',
      url: '/shop-applications',
      headers: {
        cookie: 'theme=dark; nextshop_session=good-abc',
        authorization: 'Bearer forged',
        'x-internal-key': 'guess',
        'x-forwarded-for': '6.6.6.6',
        'content-type': 'application/json',
      },
      payload: '{"items":[{"id":"p1","qty":2}]}',
    });
    assert.equal(response.statusCode, 200);
    const [seen] = core.seen;
    assert.equal(seen.headers.authorization, 'Bearer jwt-for-good-abc');
    assert.equal(seen.headers.cookie, undefined);
    assert.equal(seen.headers['x-internal-key'], undefined);
    assert.equal(seen.headers['x-forwarded-for'], '127.0.0.1');
    assert.equal(seen.body, '{"items":[{"id":"p1","qty":2}]}');
  });

  test('request tới identity giữ cookie và trả Set-Cookie về trình duyệt', async () => {
    const app = await gateway();
    const login = await app.inject({
      method: 'POST', url: '/auth/login',
      headers: { cookie: 'nextshop_session=good-abc', authorization: 'Bearer forged' },
      payload: { email: 'a@b.vn', password: 'x' },
    });
    assert.equal(login.statusCode, 200);
    assert.equal(identity.seen[0].headers.cookie, 'nextshop_session=good-abc');
    assert.equal(identity.seen[0].headers.authorization, undefined);
    assert.deepEqual(JSON.parse(identity.seen[0].body), { email: 'a@b.vn', password: 'x' });
    assert.equal(exchanges.length, 0, 'identity tự đọc cookie, không cần đổi token');

    const logout = await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie: 'nextshop_session=good-abc' } });
    assert.equal(logout.statusCode, 204);
    assert.match(String(logout.headers['set-cookie']), /nextshop_session=;/);
  });

  test('token được nhớ tạm, phiên sai thì đi tiếp như khách, đăng xuất thì quên token', async () => {
    const app = await gateway();
    const get = (session: string) => app.inject({ method: 'GET', url: '/me/shop', headers: { cookie: `nextshop_session=${session}` } });

    await Promise.all([get('good-1'), get('good-1'), get('good-1')]);
    await get('good-1');
    assert.deepEqual(exchanges, ['good-1'], 'nhiều request cùng phiên chỉ đổi một lần');
    assert.ok(core.seen.every(seen => seen.headers.authorization === 'Bearer jwt-for-good-1'));

    core.seen.length = 0;
    const anonymous = await get('expired');
    assert.equal(anonymous.statusCode, 200);
    assert.equal(core.seen[0].headers.authorization, undefined);

    await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie: 'nextshop_session=good-1' } });
    await get('good-1');
    assert.deepEqual(exchanges, ['good-1', 'expired', 'good-1']);
  });

  test('x-request-id: giữ id hợp lệ của client, tạo mới nếu không có', async () => {
    const app = await gateway();
    const given = await app.inject({ method: 'GET', url: '/catalog/products', headers: { 'x-request-id': 'web-123' } });
    assert.equal(given.headers['x-request-id'], 'web-123');
    assert.equal(core.seen[0].headers['x-request-id'], 'web-123');

    const generated = await app.inject({ method: 'GET', url: '/catalog/products', headers: { 'x-request-id': 'có dấu cách' } });
    assert.match(String(generated.headers['x-request-id']), /^[0-9a-f-]{36}$/);
  });

  test('core tắt: request tới core trả 503 tiếng Việt, đăng nhập vẫn chạy', async () => {
    const app = await gateway({ coreUrl: await deadUrl() });
    const products = await app.inject({ method: 'GET', url: '/catalog/products' });
    assert.equal(products.statusCode, 503);
    assert.equal(products.json().error.code, 'SERVICE_UNAVAILABLE');
    assert.match(products.json().error.message, /cửa hàng/);

    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: {} });
    assert.equal(login.statusCode, 200);

    const health = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(health.statusCode, 503);
    assert.deepEqual(health.json(), { status: 'degraded', services: { identity: 'up', ordering: 'up', search: 'up', media: 'up', payment: 'up', notification: 'up', chat: 'up', core: 'down' } });
  });

  test('identity tắt: request tới core vẫn đi tiếp như khách; route cần đăng nhập báo 503 thay vì 401', async () => {
    const app = await gateway({ identityUrl: await deadUrl() });
    const response = await app.inject({ method: 'GET', url: '/catalog/products', headers: { cookie: 'nextshop_session=good-1' } });
    assert.equal(response.statusCode, 200);
    assert.equal(core.seen[0].headers.authorization, undefined);

    const orders = await app.inject({ method: 'GET', url: '/me/private', headers: { cookie: 'nextshop_session=good-1' } });
    assert.equal(orders.statusCode, 503);
    assert.match(orders.json().error.message, /tài khoản/);
    // Khách chưa đăng nhập vẫn nhận 401 như thường.
    const anonymous = await app.inject({ method: 'GET', url: '/me/private' });
    assert.equal(anonymous.statusCode, 401);
  });

  test('giới hạn tần suất đăng nhập theo IP', async () => {
    const app = await gateway({ authRateLimitPerMinute: 2 });
    const login = () => app.inject({ method: 'POST', url: '/auth/login', payload: {} });
    assert.equal((await login()).statusCode, 200);
    assert.equal((await login()).statusCode, 200);
    const blocked = await login();
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error.code, 'RATE_LIMITED');
    assert.ok(Number(blocked.headers['retry-after']) > 0);
    assert.equal(identity.seen.length, 2);
    // Đổi email, đổi mật khẩu tính chung giới hạn này; request khác không bị chặn.
    assert.equal((await app.inject({ method: 'POST', url: '/me/email', payload: {} })).statusCode, 429);
    assert.equal((await app.inject({ method: 'GET', url: '/catalog/products' })).statusCode, 200);
  });

  test('body nhị phân được chuyển nguyên', async () => {
    const app = await gateway();
    const payload = Buffer.from('ảnh-giả\u0000ÿ', 'utf8');
    const response = await app.inject({
      method: 'PUT', url: '/catalog/products/p1', headers: { 'content-type': 'application/octet-stream' }, payload,
    });
    assert.equal(response.statusCode, 200);
    assert.equal(core.seen[0].body, payload.toString('utf8'));
    assert.equal(core.seen[0].headers['content-type'], 'application/octet-stream');
  });
});
