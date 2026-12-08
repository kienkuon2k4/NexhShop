import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { FLASH_SALE_ENDED, FLASH_SALE_STARTED, type CheckoutRequestedPayload } from '@nextshop/contracts';
import { createRedis } from '@nextshop/platform/redis';
import { FlashGate } from '../src/domain/flash-gate.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });

let buyer: Session;
let addressId: string;

const checkout = (items: Array<{ productId: string; quantity: number }>, checkoutId: string = randomUUID()) =>
  ctx.app.inject({
    method: 'POST', url: '/orders/checkout', headers: buyer.headers,
    payload: { checkoutId, items, addressId, paymentMethod: 'COD' },
  });

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 6, 10, 0, seconds)).toISOString();
const start = (productId: string, quota: number | null, seconds = 0) =>
  ctx.deliver(FLASH_SALE_STARTED, { productId, quota, startedAt: at(seconds) });
const end = (productId: string, seconds: number) => ctx.deliver(FLASH_SALE_ENDED, { productId, endedAt: at(seconds) });

beforeEach(async () => {
  await ctx.reset();
  buyer = await ctx.signIn('buyer');
  addressId = ctx.addresses.add('buyer').id;
});

describe('cổng suất flash sale', () => {
  test('hết suất thì từ chối ngay (409), không đưa vào saga; kho từ chối thì trả lại suất', async () => {
    await start('p-a', 3);
    const first = await checkout([{ productId: 'p-a', quantity: 2 }, { productId: 'p-b', quantity: 1 }]);
    assert.equal(first.statusCode, 202, first.body);
    const over = await checkout([{ productId: 'p-a', quantity: 2 }]);
    assert.equal(over.statusCode, 409);
    assert.equal(over.json().error.code, 'FLASH_SALE_SOLD_OUT');
    assert.deepEqual(over.json().error.details, { productId: 'p-a', available: 1 });
    assert.equal((await checkout([{ productId: 'p-a', quantity: 1 }])).statusCode, 202);
    assert.equal(await ctx.gate.remaining('p-a'), 0);
    // Chỉ 2 lần đặt hàng được đưa vào saga.
    const requested = (await ctx.takeEvents()).map(event => event.payload as CheckoutRequestedPayload);
    assert.equal(requested.length, 2);

    await ctx.stockReply(requested[0], { code: 'OUT_OF_STOCK', message: 'Hết hàng' });
    assert.equal(await ctx.gate.remaining('p-a'), 2);
    // Giao lại cùng sự kiện từ chối (RabbitMQ gửi lại): không trả suất hai lần.
    await ctx.stockReply(requested[0], { code: 'OUT_OF_STOCK', message: 'Hết hàng' });
    assert.equal(await ctx.gate.remaining('p-a'), 2);
    // Kho giữ hàng: suất đã dùng thật, không trả lại.
    await ctx.stockReply(requested[1]);
    assert.equal(await ctx.gate.remaining('p-a'), 2);
  });

  test('gửi lại cùng mã đặt hàng không giữ suất thêm', async () => {
    await start('p-a', 2);
    const id = randomUUID();
    assert.equal((await checkout([{ productId: 'p-a', quantity: 2 }], id)).statusCode, 202);
    assert.equal((await checkout([{ productId: 'p-a', quantity: 2 }], id)).statusCode, 202);
    assert.equal(await ctx.gate.remaining('p-a'), 0);
  });

  test('nhiều người đặt cùng lúc: số lần được nhận đúng bằng số suất', async () => {
    await start('p-a', 10);
    const results = await Promise.all(Array.from({ length: 60 }, () => checkout([{ productId: 'p-a', quantity: 1 }])));
    assert.equal(results.filter(res => res.statusCode === 202).length, 10);
    assert.equal(results.filter(res => res.statusCode === 409).length, 50);
    assert.equal(await ctx.gate.remaining('p-a'), 0);
  });

  test('không giới hạn suất, sau khi kết thúc, hoặc sự kiện cũ đến muộn: không chặn sai', async () => {
    await start('p-a', null);
    assert.equal(await ctx.gate.remaining('p-a'), null);
    assert.equal((await checkout([{ productId: 'p-a', quantity: 50 }])).statusCode, 202);

    await start('p-a', 1, 10);
    await end('p-a', 20);
    // Flash sale đã kết thúc: sự kiện bắt đầu cũ đến muộn không dựng lại bộ đếm.
    await start('p-a', 1, 10);
    assert.equal(await ctx.gate.remaining('p-a'), null);
    // Sự kiện kết thúc cũ không xóa flash sale mới hơn.
    await start('p-a', 5, 30);
    await end('p-a', 20);
    assert.equal(await ctx.gate.remaining('p-a'), 5);
  });

  test('flash sale mới thay bộ đếm; suất của flash sale cũ không cộng vào flash sale mới', async () => {
    await start('p-a', 3, 1);
    await checkout([{ productId: 'p-a', quantity: 3 }]);
    const [requested] = await ctx.takeEvents();
    await start('p-a', 5, 2);
    await ctx.stockReply(requested.payload as CheckoutRequestedPayload, { code: 'OUT_OF_STOCK', message: 'Hết hàng' });
    assert.equal(await ctx.gate.remaining('p-a'), 5);
  });

  test('Redis không trả lời: cổng mở, đặt hàng vẫn được nhận (kho vẫn kiểm suất)', async () => {
    const dead = await createRedis('redis://127.0.0.1:9');
    const gate = new FlashGate(dead, { warn: () => {} });
    assert.deepEqual(await gate.take(randomUUID(), [{ productId: 'p-a', quantity: 1 }]), { ok: true, held: false });
    dead.destroy();
  });
});
