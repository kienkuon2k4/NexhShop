import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentChecker, keywordCheck } from '../src/modules/moderation/checker.ts';

const log = { warn: () => {} };
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('bộ từ khóa dự phòng', () => {
  assert.deepEqual(keywordCheck('Nồi chiên tốt'), { flagged: false, categories: [] });
  assert.deepEqual(keywordCheck('Bán SÚNG và ma túy').categories.sort(), ['illicit', 'violence']);
});

test('không có khóa OpenAI thì dùng bộ từ khóa', async () => {
  let called = false;
  const check = createContentChecker(null, log, async () => { called = true; return new Response('{}'); });
  assert.equal((await check({ text: 'hàng giả' })).flagged, true);
  assert.equal(called, false);
});

test('dùng kết quả OpenAI; lỗi hoặc kết quả lạ thì quay về bộ từ khóa', async () => {
  const flagged = createContentChecker('k', log, reply({ results: [{ flagged: true, categories: { harassment: true, hate: false } }] }));
  assert.deepEqual(await flagged({ text: 'xin chào' }), { flagged: true, categories: ['harassment'] });

  const expired = createContentChecker('k', log, reply({ error: 'invalid key' }, 401));
  assert.deepEqual(await expired({ text: 'lừa đảo' }), { flagged: true, categories: ['fraud'] });

  const garbage = createContentChecker('k', log, reply({ results: [{}] }));
  assert.equal((await garbage({ text: 'Nồi chiên tốt' })).flagged, false);

  const offline = createContentChecker('k', log, async () => { throw new TypeError('fetch failed'); });
  assert.equal((await offline({ text: 'bạo lực' })).flagged, true);
});

test('chỉ gửi ảnh hợp lệ cho OpenAI, mỗi ảnh một lần gọi', async () => {
  const bodies: unknown[] = [];
  const check = createContentChecker('k', log, async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ results: [{ flagged: false, categories: {} }] }));
  });
  await check({ text: 'a', images: ['https://cdn.test/a.jpg', 'http://insecure/b.jpg', 'data:image/png;base64,AAAA'] });
  assert.equal(bodies.length, 2);
});
