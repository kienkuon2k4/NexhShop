import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ModerationUnavailableError, createContentChecker, createImageResolver, createProductReviewer, keywordCheck, openAiModerate,
} from '../src/modules/moderation/checker.ts';

const log = { warn: () => {} };
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('bộ từ khóa dự phòng', () => {
  assert.deepEqual(keywordCheck('Nồi chiên tốt'), { flagged: false, categories: [] });
  assert.deepEqual(keywordCheck('Bán SÚNG và ma túy').categories.sort(), ['illicit', 'violence']);
  assert.deepEqual(keywordCheck('Phim 18+, hàng fake!').categories.sort(), ['fraud', 'sexual']);
  // Từ cấm nằm trong từ khác thì không tính; chữ viết kiểu tổ hợp (macOS) vẫn nhận ra.
  for (const ok of ['Mình rất thích, đúng ý mình', 'Áo unisex', 'Killua', 'Học làm hackathon']) assert.equal(keywordCheck(ok).flagged, false, ok);
  assert.equal(keywordCheck('bán mìn'.normalize('NFD')).flagged, true);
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

test('ảnh đánh giá được đổi sang dạng OpenAI đọc được; không đọc được ảnh thì quay về bộ từ khóa', async () => {
  const sent: string[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)).input.at(-1).image_url?.url);
    return new Response(JSON.stringify({ results: [{ flagged: true, categories: { sexual: true } }] }));
  };
  const check = createContentChecker('k', log, fetchImpl, async () => 'data:image/webp;base64,AQID');
  assert.equal((await check({ text: 'tốt', images: ['/api/v1/media/files/x/display.webp'] })).flagged, true);
  assert.deepEqual(sent, ['data:image/webp;base64,AQID']);
  const broken = createContentChecker('k', log, fetchImpl, async () => { throw new Error('media tắt'); });
  assert.equal((await broken({ text: 'tốt', images: ['/x'] })).flagged, false);
  assert.equal((await broken({ text: 'lừa đảo', images: ['/x'] })).flagged, true);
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

test('kiểm duyệt nền: lỗi tạm thời (mạng, 429, 5xx) là 503 để thử lại; lỗi khác không thử lại', async () => {
  const content = { text: 'a' };
  await assert.rejects(openAiModerate('k', content, async () => { throw new TypeError('fetch failed'); }), { status: 503 });
  await assert.rejects(openAiModerate('k', content, reply({}, 429)), { status: 503 });
  await assert.rejects(openAiModerate('k', content, reply({}, 502)), { status: 503 });
  await assert.rejects(openAiModerate('k', content, reply({}, 401)), ModerationUnavailableError);
  await assert.rejects(openAiModerate('k', content, reply({ results: [{}] })), ModerationUnavailableError);
});

test('ảnh của service media được đọc (thumbnail) và gửi dạng data URL; ảnh đã xóa bỏ qua', async () => {
  const id = '0b7c1f9e-7a1e-4c55-9a43-5b1f8f1d2e3a';
  const asked: string[] = [];
  const resolve = createImageResolver('http://media:4400', async url => {
    asked.push(String(url));
    return String(url).includes(id) ? new Response(new Uint8Array([1, 2, 3])) : new Response('', { status: 404 });
  });
  assert.equal(await resolve(`/api/v1/media/files/${id}/display.webp`), 'data:image/webp;base64,AQID');
  assert.equal(asked[0], `http://media:4400/media/files/${id}/thumb.webp`);
  assert.equal(await resolve('/api/v1/media/files/11111111-1111-1111-1111-111111111111/thumb.webp'), null);
  assert.equal(await resolve('https://cdn.test/a.jpg'), 'https://cdn.test/a.jpg');
  await assert.rejects(createImageResolver('http://media:4400', async () => new Response('', { status: 503 }))(
    `/api/v1/media/files/${id}/thumb.webp`), { status: 503 });

  assert.equal(createProductReviewer(null, 'http://media:4400'), null);
  const bodies: Array<{ input: Array<{ type: string; image_url?: { url: string } }> }> = [];
  const review = createProductReviewer('k', 'http://media:4400', async (url, init) => {
    if (String(url).startsWith('http://media')) return new Response(new Uint8Array([1, 2, 3]));
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ results: [{ flagged: false, categories: {} }] }));
  })!;
  await review({ text: 'Nồi', images: [`/api/v1/media/files/${id}/display.webp`] });
  assert.equal(bodies[0].input[1].image_url?.url, 'data:image/webp;base64,AQID');
});
