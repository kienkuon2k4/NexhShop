import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internalApi } from '@nextshop/contracts';
import { AppError } from '../src/http.ts';
import { callInternal, createInternalClient } from '../src/internal.ts';

/** Client nội bộ với fetch giả: ghi lại request, trả `reply`. */
const fakeClient = (reply: unknown) => {
  const calls: { method: string; url: string; body: unknown }[] = [];
  const client = createInternalClient({
    name: 'thử', baseUrl: 'http://svc:1/', key: 'k',
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined });
      return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch,
  });
  return { client, calls };
};

test('callInternal gọi đúng method và đường dẫn của hợp đồng, bỏ trường ngoài hợp đồng', async () => {
  const { client, calls } = fakeClient({ shops: [{ sellerId: 's', shopName: 'S', secret: 'x' }] });
  assert.deepEqual(await callInternal(client, internalApi.shopsLookup, { body: { sellerIds: ['s'] } }),
    { shops: [{ sellerId: 's', shopName: 'S' }] });
  assert.deepEqual(calls, [{ method: 'POST', url: 'http://svc:1/internal/shops/lookup', body: { sellerIds: ['s'] } }]);

  const address = { id: 'a', receiverName: 'A', phone: '0988', addressLine: 'x', ward: 'w', district: 'd', city: 'c', label: 'HOME', isDefault: true };
  const book = fakeClient({ address });
  await callInternal(book.client, internalApi.userAddress, { params: { userId: 'u 1', addressId: 'a/b' } });
  assert.deepEqual(book.calls, [{ method: 'GET', url: 'http://svc:1/internal/users/u%201/addresses/a%2Fb', body: undefined }]);
});

test('phản hồi sai hợp đồng: 502 CONTRACT_MISMATCH, chi tiết chỉ nằm trong lỗi (để ghi log)', async () => {
  const { client } = fakeClient({ shops: [{ sellerId: 's' }] });
  const error = await callInternal(client, internalApi.shopsLookup, { body: { sellerIds: ['s'] } }).catch(e => e);
  assert.ok(error instanceof AppError);
  assert.equal(error.status, 502);
  assert.equal(error.code, 'CONTRACT_MISMATCH');
  assert.equal(error.details, undefined);
  assert.equal((error as unknown as { contract: { route: string } }).contract.route, '/internal/shops/lookup');
});

test('body sai hợp đồng: không gửi đi', async () => {
  const { client, calls } = fakeClient({ shops: [] });
  await assert.rejects(callInternal(client, internalApi.shopsLookup, { body: { sellerIds: 'khong-phai-mang' } as never }));
  assert.equal(calls.length, 0);
});
