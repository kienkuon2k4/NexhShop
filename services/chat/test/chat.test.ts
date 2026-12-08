import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { UserDto, UserRole } from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import type { Directory } from '../src/clients/directory.ts';
import { CHANNEL } from '../src/data/repository.ts';

const TEST_DATABASE_URL = process.env.TEST_CHAT_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_chat_test';
await ensureDatabase(TEST_DATABASE_URL);
const config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const quiet = { info: () => {}, warn: () => {} };
const listener = new PgListener({ databaseUrl: TEST_DATABASE_URL, channel: CHANNEL, log: quiet }).start();

const users = new Map<string, UserDto>();
let coreDown = false;
const directory: Directory = {
  findUsers: async ids => new Map(ids.filter(id => users.has(id)).map(id => [id, users.get(id)!])),
  findShopNames: async ids => coreDown ? new Map() : new Map(ids.map(id => [id, `Shop của ${id}`])),
};
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const app = await buildApp({ config, db, directory, listener, keySet: localKeySet({ keys: [jwk] }), heartbeatMs: 200 });
await app.listen({ host: '127.0.0.1', port: 0 });
const address = app.server.address();
const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

async function as(id: string, role: UserRole = 'CUSTOMER') {
  const user: UserDto = { id, email: `${id}@test.vn`, name: `Tài khoản ${id}`, role, phone: null };
  users.set(id, user);
  const token = await new SignJWT(claimsFromUser(user)).setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  return { authorization: `Bearer ${token}` };
}

const call = (headers: Record<string, string> | null, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: headers ?? {}, ...(payload ? { payload } : {}) });

/** Đọc các sự kiện `changed` từ luồng SSE tới khi đủ `count` hoặc hết thời gian. */
async function changes(headers: Record<string, string>, count: number, during: () => Promise<void>, timeoutMs = 3000) {
  const controller = new AbortController();
  const response = await fetch(`${base}/support/stream`, { headers, signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  const seen: string[] = [];
  let buffer = '';
  let ready = false;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    while (seen.length < count) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let split: number;
      while ((split = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        if (block.startsWith('event: ready') && !ready) {
          ready = true;
          await during();
        }
        if (block.startsWith('event: changed')) seen.push(JSON.parse(block.split('\ndata: ')[1]!).conversationId);
      }
    }
  } catch (error) {
    if ((error as Error).name !== 'AbortError') throw error;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return seen;
}

beforeEach(async () => {
  await db.query('TRUNCATE support.conversations, support.messages RESTART IDENTITY CASCADE');
  users.clear();
  coreDown = false;
});
after(async () => {
  await app.close();
  await listener.close();
  await db.end();
});

describe('hỗ trợ khách hàng', () => {
  test('mỗi người chỉ thấy hội thoại của mình; quản trị viên thấy và trả lời mọi hội thoại', async () => {
    const buyer = await as('buyer');
    const otherBuyer = await as('other');
    const admin = await as('admin', 'ADMIN');
    assert.equal((await call(null, 'GET', '/support/conversation')).statusCode, 401);
    assert.equal((await call(buyer, 'GET', '/support/conversation')).json().conversation, null);
    assert.equal((await call(buyer, 'POST', '/support/messages', { text: '   ' })).statusCode, 400);

    const sent = (await call(buyer, 'POST', '/support/messages', { text: 'Đơn của tôi khi nào giao?' })).json().conversation;
    assert.equal(sent.isConnectingAgent, true);
    assert.equal(sent.unreadCountForAdmin, 1);
    assert.equal(sent.messages[0].senderName, 'Tài khoản buyer');
    assert.equal((await call(otherBuyer, 'GET', '/support/conversation')).json().conversation, null);
    assert.equal((await call(buyer, 'GET', '/admin/support/conversations')).statusCode, 403);
    assert.equal((await call(buyer, 'POST', '/admin/support/conversations/buyer/messages', { text: 'giả admin' })).statusCode, 403);

    // Yêu cầu gặp người thật khi đang chờ thì không thêm thông báo trùng.
    await call(buyer, 'POST', '/support/agent');
    assert.equal((await call(buyer, 'GET', '/support/conversation')).json().conversation.messages.length, 1);
    await call(buyer, 'POST', '/support/bot');
    const reconnected = (await call(buyer, 'POST', '/support/agent')).json().conversation;
    assert.equal(reconnected.messages.at(-1).senderName, 'Hệ Thống');
    assert.equal(reconnected.unreadCountForAdmin, 2);

    const [conversation] = (await call(admin, 'GET', '/admin/support/conversations')).json().conversations;
    assert.equal(conversation.userEmail, 'buyer@test.vn');
    assert.equal(conversation.shopName, null);
    assert.equal((await call(admin, 'POST', '/admin/support/conversations/buyer/read')).statusCode, 204);
    const replied = (await call(admin, 'POST', '/admin/support/conversations/buyer/messages', { text: 'Chiều nay ạ.' }))
      .json().conversation;
    assert.equal(replied.unreadCountForAdmin, 0);
    assert.equal(replied.messages.at(-1).sender, 'agent');
    assert.equal((await call(buyer, 'GET', '/support/conversation')).json().conversation.messages.at(-1).text, 'Chiều nay ạ.');
    assert.equal((await call(admin, 'POST', '/admin/support/conversations/nobody/messages', { text: 'x' })).statusCode, 404);
  });

  test('tên shop của người bán lấy từ core; core không trả lời thì vẫn hiện hội thoại', async () => {
    const seller = await as('seller-1', 'SELLER');
    const admin = await as('admin', 'ADMIN');
    await call(seller, 'POST', '/support/messages', { text: 'Hỏi về flash sale' });
    assert.equal((await call(admin, 'GET', '/admin/support/conversations')).json().conversations[0].shopName, 'Shop của seller-1');
    coreDown = true;
    const [conversation] = (await call(admin, 'GET', '/admin/support/conversations')).json().conversations;
    assert.equal(conversation.shopName, null);
    assert.equal(conversation.messages.length, 1);
  });
});

describe('thời gian thực (SSE)', () => {
  test('tin quản trị viên trả lời đến ngay luồng của người dùng; người khác không nhận', async () => {
    const buyer = await as('buyer');
    const other = await as('other');
    const admin = await as('admin', 'ADMIN');
    await call(buyer, 'POST', '/support/messages', { text: 'Alo' });

    const [mine, others] = await Promise.all([
      changes(buyer, 1, async () => {
        await call(admin, 'POST', '/admin/support/conversations/buyer/messages', { text: 'Shop nghe' });
      }),
      changes(other, 1, async () => {}, 800),
    ]);
    assert.deepEqual(mine, ['buyer']);
    assert.deepEqual(others, []);
  });

  test('quản trị viên nhận tín hiệu của mọi hội thoại; tín hiệu dồn dập được gộp', async () => {
    const a = await as('a');
    const b = await as('b');
    const admin = await as('admin', 'ADMIN');
    const seen = await changes(admin, 3, async () => {
      await Promise.all([
        call(a, 'POST', '/support/messages', { text: '1' }),
        call(a, 'POST', '/support/messages', { text: '2' }),
        call(b, 'POST', '/support/messages', { text: '3' }),
      ]);
    }, 1200);
    assert.deepEqual([...new Set(seen)].sort(), ['a', 'b']);
    // Ba tín hiệu cùng lúc: hai tin của a nằm trong một lần gộp 100ms, nên chỉ hai sự kiện.
    assert.equal(seen.length, 2);
  });

  test('chưa đăng nhập: 401', async () => {
    assert.equal((await fetch(`${base}/support/stream`)).status, 401);
  });
});
