import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { correlationId } from '../src/context.ts';
import { createInternalClient } from '../src/internal.ts';
import { enqueueEvent } from '../src/messaging.ts';
import { registry, startMetricsServer } from '../src/metrics.ts';
import { createServiceApp } from '../src/service.ts';

test('mã request từ x-request-id thành correlation id cho handler, lời gọi nội bộ và sự kiện phát ra', async () => {
  // Service "phía dưới" ghi lại header nhận được.
  const downstream = Fastify();
  let forwarded: unknown;
  downstream.get('/internal/x', async request => {
    forwarded = request.headers['x-request-id'];
    return { ok: true };
  });
  const downstreamUrl = await downstream.listen({ host: '127.0.0.1', port: 0 });
  const call = createInternalClient({ name: 'x', baseUrl: downstreamUrl, key: 'k' });

  const queries: unknown[][] = [];
  const fakeDb = { query: async (...args: unknown[]) => { queries.push(args); return { rows: [], rowCount: 1 }; } };
  const app = createServiceApp({ name: 'thu', env: 'test', logLevel: 'silent' });
  app.get('/work', async () => {
    await new Promise(resolve => setTimeout(resolve, 5));
    await call('GET', '/internal/x');
    const envelope = await enqueueEvent(fakeDb as never, { producer: 'thu', type: 'a.b', payload: {} });
    return { seen: correlationId(), event: envelope.correlationId };
  });

  const given = await app.inject({ method: 'GET', url: '/work', headers: { 'x-request-id': 'req-123' } });
  assert.deepEqual(given.json(), { seen: 'req-123', event: 'req-123' });
  assert.equal(given.headers['x-request-id'], 'req-123');
  assert.equal(forwarded, 'req-123');

  // Mã lạ (có ký tự xuống dòng...) bị thay bằng mã mới.
  const bad = await app.inject({ method: 'GET', url: '/work', headers: { 'x-request-id': 'a b\nc' } });
  assert.notEqual(bad.json().seen, 'a b\nc');
  assert.match(bad.json().seen, /^[0-9a-f-]{36}$/);
  assert.equal(bad.json().event, bad.json().seen);

  assert.equal((await app.inject({ method: 'GET', url: '/health/live' })).statusCode, 200);
  await app.close();
  await downstream.close();
});

test('metrics theo route mẫu, phục vụ trên cổng riêng', async () => {
  const app = createServiceApp({ name: 'thu', env: 'test', logLevel: 'silent' });
  app.get('/items/:id', async () => ({}));
  await app.inject({ method: 'GET', url: '/items/123' });
  await app.inject({ method: 'GET', url: '/items/456' });
  const text = await registry.metrics();
  assert.match(text, /http_server_duration_seconds_count\{service="thu",method="GET",route="\/items\/:id",status="200"\} 2/);
  assert.doesNotMatch(text, /route="\/items\/123"/);

  const server = startMetricsServer(0) ?? startMetricsServer(39_464, '127.0.0.1');
  await new Promise(resolve => server!.listening ? resolve(null) : server!.once('listening', resolve));
  const response = await fetch('http://127.0.0.1:39464/metrics');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /process_cpu_user_seconds_total/);
  assert.equal((await fetch('http://127.0.0.1:39464/khac')).status, 404);
  server!.close();
  await app.close();
});
