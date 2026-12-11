import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { ShopChatDto, UserDto, UserRole } from '@nextshop/contracts';
import { serviceUnavailable } from '@nextshop/platform/http';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';
import type { Directory, ProductCard } from '../src/clients/directory.ts';
import { CHANNEL } from '../src/data/repository.ts';
import { SHOP_CHAT_CHANNEL } from '../src/data/shop-chat.ts';

const TEST_DATABASE_URL = process.env.TEST_CHAT_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_chat_test';
await ensureDatabase(TEST_DATABASE_URL);
const config = { ...loadConfig({ NODE_ENV: 'test' }), databaseUrl: TEST_DATABASE_URL };
const db = createDb(TEST_DATABASE_URL);
await migrate(db);
const quiet = { info: () => {}, warn: () => {} };
const listener = new PgListener({ databaseUrl: TEST_DATABASE_URL, channel: CHANNEL, log: quiet }).start();
const shopChatListener = new PgListener({ databaseUrl: TEST_DATABASE_URL, channel: SHOP_CHAT_CHANNEL, log: quiet }).start();

const users = new Map<string, UserDto>();
const products = new Map<string, ProductCard>([
  ['p-1', { id: 'p-1', sellerId: 'shop', title: 'Nồi chiên', slug: 'noi-chien', image: null }],
  ['p-2', { id: 'p-2', sellerId: 'shop-khac', title: 'Áo', slug: 'ao', image: null }],
]);
let coreDown = false;
const directory: Directory = {
  findUsers: async ids => new Map(ids.filter(id => users.has(id)).map(id => [id, users.get(id)!])),
  findShopNames: async ids => coreDown ? new Map() : new Map(ids.map(id => [id, `Shop của ${id}`])),
  shopExists: async id => {
    if (coreDown) throw serviceUnavailable('cửa hàng');
    return users.get(id)?.role === 'SELLER';
  },
  findProduct: async id => {
    if (coreDown) throw serviceUnavailable('cửa hàng');
    return products.get(id) ?? null;
  },
};
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const app = await buildApp({ config, db, directory, listener, shopChatListener, keySet: localKeySet({ keys: [jwk] }), heartbeatMs: 200 });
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

/** Đọc các sự kiện `changed` (id hội thoại) và `chats` từ luồng SSE tới khi đủ `count` hoặc hết thời gian. */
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
        if (block.startsWith('event: chats')) seen.push('chats');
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
  await db.query('TRUNCATE support.conversations, support.messages, shop_chat.chats, shop_chat.messages RESTART IDENTITY CASCADE');
  users.clear();
  coreDown = false;
});
after(async () => {
  await app.close();
  await listener.close();
  await shopChatListener.close();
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
    assert.equal(sent.unreadCountForAdmin, 1);
    assert.equal(sent.messages[0].senderName, 'Tài khoản buyer');
    assert.equal((await call(otherBuyer, 'GET', '/support/conversation')).json().conversation, null);
    assert.equal((await call(buyer, 'GET', '/admin/support/conversations')).statusCode, 403);
    assert.equal((await call(buyer, 'POST', '/admin/support/conversations/buyer/messages', { text: 'giả admin' })).statusCode, 403);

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

  test('tin nhắn giữa người mua và shop báo cho đúng hai bên, quản trị viên không nhận', async () => {
    const buyer = await as('buyer');
    const seller = await as('shop', 'SELLER');
    const other = await as('other');
    const admin = await as('admin', 'ADMIN');
    const seen = await Promise.all([
      changes(seller, 1, async () => { await call(buyer, 'POST', '/chats/shops/shop/messages', { text: 'Còn hàng không?' }); }),
      changes(buyer, 1, async () => {}),
      changes(other, 1, async () => {}, 800),
      changes(admin, 1, async () => {}, 800),
    ]);
    assert.deepEqual(seen, [['chats'], ['chats'], [], []]);
  });

  test('chưa đăng nhập: 401', async () => {
    assert.equal((await fetch(`${base}/support/stream`)).status, 401);
  });
});

describe('chat người mua - shop', () => {
  const chatsOf = async (headers: Record<string, string>): Promise<ShopChatDto[]> => (await call(headers, 'GET', '/chats')).json().chats;
  const toShop = (headers: Record<string, string>, payload: object, sellerId = 'shop') =>
    call(headers, 'POST', `/chats/shops/${sellerId}/messages`, payload);

  test('người mua hỏi kèm sản phẩm, shop trả lời; số chưa đọc và đã xem của từng bên', async () => {
    const buyer = await as('buyer');
    const seller = await as('shop', 'SELLER');
    assert.equal((await call(null, 'GET', '/chats')).statusCode, 401);
    assert.deepEqual(await chatsOf(buyer), []);

    const sent = await toShop(buyer, { text: '  Còn hàng không? ', productId: 'p-1' });
    assert.equal(sent.statusCode, 200, sent.body);
    const chat: ShopChatDto = sent.json().chat;
    assert.deepEqual([chat.side, chat.other, chat.unread, chat.otherReadId], ['BUYER', { id: 'shop', name: 'Shop của shop' }, 0, 0]);
    assert.deepEqual([chat.lastMessage.text, chat.lastMessage.product],
      ['Còn hàng không?', { id: 'p-1', title: 'Nồi chiên', slug: 'noi-chien', image: null }]);
    await toShop(buyer, { text: 'Alo shop' });

    const [incoming] = await chatsOf(seller);
    // Shop chỉ thấy tên người mua, không thấy email.
    assert.deepEqual([incoming!.side, incoming!.other, incoming!.unread], ['SELLER', { id: 'buyer', name: 'Tài khoản buyer' }, 2]);
    const { messages, hasMore } = (await call(seller, 'GET', `/chats/${chat.id}/messages`)).json();
    assert.deepEqual([messages.map((m: { text: string }) => m.text), hasMore], [['Còn hàng không?', 'Alo shop'], false]);

    // Đọc tới tin đầu: còn một tin chưa đọc; đọc hết thì người mua thấy "đã xem".
    assert.equal((await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: messages[0].id })).statusCode, 204);
    assert.equal((await chatsOf(seller))[0]!.unread, 1);
    assert.equal((await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: messages[1].id })).statusCode, 204);
    assert.equal((await chatsOf(seller))[0]!.unread, 0);
    assert.equal((await chatsOf(buyer))[0]!.otherReadId, messages[1].id);

    const replied = await call(seller, 'POST', `/chats/${chat.id}/messages`, { text: 'Còn bạn nhé' });
    assert.equal(replied.json().chat.lastMessage.sender, 'SELLER');
    assert.equal((await chatsOf(buyer))[0]!.unread, 1);
    // Trả lời tức là đã đọc.
    await call(buyer, 'POST', `/chats/${chat.id}/messages`, { text: 'Cảm ơn shop' });
    assert.equal((await chatsOf(buyer))[0]!.unread, 0);
    assert.equal((await chatsOf(buyer)).length, 1);
  });

  test('id "đã đọc" gửi bừa không che mất tin đến sau; đọc lại tin cũ không lùi', async () => {
    const buyer = await as('buyer');
    const seller = await as('shop', 'SELLER');
    const { chat } = (await toShop(buyer, { text: 'Một' })).json();
    await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: 999_999 });
    assert.equal((await chatsOf(seller))[0]!.unread, 0);
    await toShop(buyer, { text: 'Hai' });
    assert.equal((await chatsOf(seller))[0]!.unread, 1);
    const last = (await chatsOf(seller))[0]!.lastMessage.id;
    await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: last });
    await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: chat.lastMessage.id });
    assert.equal((await chatsOf(seller))[0]!.unread, 0);
    assert.equal((await call(seller, 'POST', `/chats/${chat.id}/read`, { messageId: 0 })).statusCode, 400);
  });

  test('người ngoài (kể cả quản trị viên) không đọc, không nhắn được vào cuộc trò chuyện của người khác', async () => {
    const buyer = await as('buyer');
    await as('shop', 'SELLER');
    const { chat } = (await toShop(buyer, { text: 'Riêng tư' })).json();
    for (const outsider of [await as('other'), await as('shop-khac', 'SELLER'), await as('admin', 'ADMIN')]) {
      assert.deepEqual(await chatsOf(outsider), []);
      assert.equal((await call(outsider, 'GET', `/chats/${chat.id}/messages`)).statusCode, 404);
      assert.equal((await call(outsider, 'POST', `/chats/${chat.id}/messages`, { text: 'chen vào' })).statusCode, 404);
      assert.equal((await call(outsider, 'POST', `/chats/${chat.id}/read`, { messageId: 1 })).statusCode, 404);
    }
    assert.equal((await call(buyer, 'GET', '/chats/abc/messages')).statusCode, 400);
  });

  test('không nhắn được cho chính mình, người không có shop, sản phẩm shop khác, tin trống', async () => {
    const buyer = await as('buyer');
    const seller = await as('shop', 'SELLER');
    assert.equal((await toShop(seller, { text: 'Tự nhắn' })).json().error.code, 'CHAT_SELF');
    assert.equal((await toShop(buyer, { text: 'Alo' }, 'buyer-2')).statusCode, 404);
    for (const productId of ['p-2', 'khong-co']) {
      assert.equal((await toShop(buyer, { text: 'Hỏi', productId })).json().error.code, 'CHAT_PRODUCT');
    }
    assert.equal((await toShop(buyer, { text: '   ' })).statusCode, 400);
    assert.equal((await toShop(buyer, { text: 'x'.repeat(2001) })).statusCode, 400);
    assert.deepEqual(await chatsOf(seller), []);
  });

  test('người bán cũng mua hàng ở shop khác: hai vai trong cùng một danh sách', async () => {
    const buyer = await as('buyer');
    const seller = await as('shop', 'SELLER');
    await as('shop-khac', 'SELLER');
    await toShop(buyer, { text: 'Hỏi shop' });
    await toShop(seller, { text: 'Shop đi mua hàng' }, 'shop-khac');
    assert.deepEqual((await chatsOf(seller)).map(chat => [chat.side, chat.other.id]), [['BUYER', 'shop-khac'], ['SELLER', 'buyer']]);
  });

  test('core tắt: không mở được cuộc mới, cuộc đã có vẫn nhắn tiếp', async () => {
    const buyer = await as('buyer');
    await as('shop', 'SELLER');
    coreDown = true;
    assert.equal((await toShop(buyer, { text: 'Alo' })).statusCode, 503);
    coreDown = false;
    await toShop(buyer, { text: 'Alo' });
    coreDown = true;
    const again = await toShop(buyer, { text: 'Shop còn đó không?' });
    assert.equal(again.statusCode, 200, again.body);
    assert.equal(again.json().chat.other.name, 'Gian hàng');
  });

  test('hai tin đầu gửi cùng lúc chỉ mở một cuộc; tin cũ tải theo trang', async () => {
    const buyer = await as('buyer');
    await as('shop', 'SELLER');
    await Promise.all(Array.from({ length: 55 }, (_, i) => toShop(buyer, { text: `Tin ${i}` })));
    const chats = await chatsOf(buyer);
    assert.equal(chats.length, 1);
    const url = `/chats/${chats[0]!.id}/messages`;
    const recent = (await call(buyer, 'GET', url)).json();
    assert.deepEqual([recent.messages.length, recent.hasMore], [50, true]);
    const older = (await call(buyer, 'GET', `${url}?before=${recent.messages[0].id}`)).json();
    assert.deepEqual([older.messages.length, older.hasMore], [5, false]);
    const ids = [...older.messages, ...recent.messages].map((m: { id: number }) => m.id);
    assert.deepEqual(ids, [...ids].sort((x, y) => x - y));
    assert.equal(new Set(ids).size, 55);
    assert.equal(chats[0]!.lastMessage.id, ids.at(-1));
  });
});
