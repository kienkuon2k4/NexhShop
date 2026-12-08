import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { DeleteBucketCommand, DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import type { UserDto, UserRole } from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser, localKeySet } from '@nextshop/platform/auth';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { Storage } from '../src/clients/storage.ts';

// Kho S3 thật (npm run infra:up: SeaweedFS ở cổng 8333). Mỗi lần chạy một bucket riêng.
const S3_ENDPOINT = process.env.TEST_S3_ENDPOINT ?? 'http://localhost:8333';
const config = loadConfig({
  NODE_ENV: 'test', S3_ENDPOINT, S3_BUCKET: `test-${randomUUID().slice(0, 8)}`, MEDIA_PUBLIC_URL: '/api/v1/media/files',
});
const storage = new Storage(config.s3);
const { privateKey, publicKey } = await generateKeyPair(JWT_ALGORITHM);
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: JWT_ALGORITHM };
const app = await buildApp({ config, storage, keySet: localKeySet({ keys: [jwk] }) });

async function as(id: string, role: UserRole) {
  const user: UserDto = { id, email: `${id}@test.vn`, name: id, role, phone: null };
  const token = await new SignJWT(claimsFromUser(user)).setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'test' })
    .setSubject(id).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  return { authorization: `Bearer ${token}` };
}

async function dropBucket(bucket: string) {
  const s3 = new S3Client({
    endpoint: S3_ENDPOINT, region: config.s3.region, forcePathStyle: true,
    credentials: { accessKeyId: config.s3.accessKey, secretAccessKey: config.s3.secretKey },
  });
  for (;;) {
    const { Contents = [] } = await s3.send(new ListObjectsV2Command({ Bucket: bucket }));
    if (!Contents.length) break;
    await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: Contents.map(item => ({ Key: item.Key! })) } }));
  }
  await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
}

/** Ảnh PNG thật để thử (có EXIF giả để kiểm tra đã bị bỏ). */
const png = (width: number, height: number) => sharp({
  create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } },
}).png().withMetadata({ exif: { IFD0: { Copyright: 'bí mật' } } }).toBuffer();

/** Toàn bộ luồng như trình duyệt: xin vé → PUT lên kho → hoàn tất. */
async function upload(headers: Record<string, string>, file: Buffer, contentType = 'image/png', declared = file.length) {
  const ticket = await app.inject({ method: 'POST', url: '/media/uploads', headers, payload: { contentType, size: declared } });
  assert.equal(ticket.statusCode, 201, ticket.body);
  const { uploadId, uploadUrl, headers: putHeaders } = ticket.json();
  const put = await fetch(uploadUrl, { method: 'PUT', headers: putHeaders, body: new Uint8Array(file) });
  return { uploadId, put, complete: () => app.inject({ method: 'POST', url: `/media/uploads/${uploadId}/complete`, headers }) };
}

describe('media', () => {
  let seller: Record<string, string>;
  let other: Record<string, string>;
  let buyer: Record<string, string>;

  before(async () => {
    await storage.ensureBucket();
    seller = await as('seller-1', 'SELLER');
    other = await as('seller-2', 'SELLER');
    buyer = await as('buyer-1', 'CUSTOMER');
  });

  after(async () => {
    await app.close();
    await dropBucket(config.s3.bucket);
  });

  test('tải ảnh lên bằng presigned URL: tạo bản hiển thị ≤1200px và thumbnail ≤400px dạng WebP, bỏ EXIF', async () => {
    const { uploadId, put, complete } = await upload(seller, await png(2400, 1600));
    assert.equal(put.status, 200, await put.text());
    const done = await complete();
    assert.equal(done.statusCode, 200, done.body);
    const { image } = done.json();
    assert.equal(image.id, uploadId);
    assert.equal(image.url, `/api/v1/media/files/${uploadId}/display.webp`);
    assert.equal(image.thumbnailUrl, `/api/v1/media/files/${uploadId}/thumb.webp`);
    assert.deepEqual([image.width, image.height], [1200, 800]);

    const display = await app.inject({ method: 'GET', url: `/media/files/${uploadId}/display.webp` });
    assert.equal(display.statusCode, 200);
    assert.equal(display.headers['content-type'], 'image/webp');
    assert.match(String(display.headers['cache-control']), /immutable/);
    const meta = await sharp(display.rawPayload).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.exif, undefined);
    const thumb = await sharp((await app.inject({ method: 'GET', url: `/media/files/${uploadId}/thumb.webp` })).rawPayload).metadata();
    assert.deepEqual([thumb.width, thumb.height], [400, 267]);
    const cached = await app.inject({
      method: 'GET', url: `/media/files/${uploadId}/display.webp`, headers: { 'if-none-match': String(display.headers.etag) },
    });
    assert.equal(cached.statusCode, 304);

    // Gọi hoàn tất lần nữa (mạng chập chờn): trả lại đúng ảnh, không lỗi.
    const again = await complete();
    assert.equal(again.statusCode, 200, again.body);
    assert.deepEqual(again.json().image, image);
  });

  test('ảnh nhỏ không bị phóng to', async () => {
    const { complete } = await upload(seller, await png(300, 200));
    assert.deepEqual([(await complete()).json().image.width], [300]);
  });

  test('chỉ người bán/quản trị viên được tải; chỉ người xin vé được hoàn tất', async () => {
    const payload = { contentType: 'image/png', size: 100 };
    assert.equal((await app.inject({ method: 'POST', url: '/media/uploads', payload })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/media/uploads', headers: buyer, payload })).statusCode, 403);
    const { uploadId } = await upload(seller, await png(50, 50));
    const stolen = await app.inject({ method: 'POST', url: `/media/uploads/${uploadId}/complete`, headers: other });
    assert.equal(stolen.statusCode, 404);
  });

  test('chặn file sai loại, quá lớn, không phải ảnh thật, hoặc khác kích thước đã khai', async () => {
    const big = await app.inject({ method: 'POST', url: '/media/uploads', headers: seller, payload: { contentType: 'image/png', size: 6 * 1024 * 1024 } });
    assert.equal(big.statusCode, 400);
    const gif = await app.inject({ method: 'POST', url: '/media/uploads', headers: seller, payload: { contentType: 'image/gif', size: 10 } });
    assert.equal(gif.statusCode, 400);

    // Khai là PNG nhưng nội dung là HTML: tải lên được (kho không đọc nội dung) nhưng hoàn tất bị từ chối và file bị xóa.
    const fake = Buffer.from('<html><script>alert(1)</script></html>');
    const { uploadId, put, complete } = await upload(seller, fake);
    assert.equal(put.status, 200);
    const rejected = await complete();
    assert.equal(rejected.statusCode, 422);
    assert.equal(rejected.json().error.code, 'INVALID_IMAGE');
    assert.equal((await complete()).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: `/media/files/${uploadId}/display.webp` })).statusCode, 404);

    // PUT nhiều byte hơn kích thước đã ký: kho từ chối.
    const lied = await upload(seller, await png(400, 400), 'image/png', 10);
    assert.notEqual(lied.put.status, 200);
  });

  test('ảnh không tồn tại trả 404; đường dẫn lạ bị chặn', async () => {
    assert.equal((await app.inject({ method: 'GET', url: `/media/files/${randomUUID()}/thumb.webp` })).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: `/media/files/${randomUUID()}/x.html` })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/media/files/..%2Fincoming/thumb.webp' })).statusCode, 400);
  });

  test('kho tắt: API trả 503 "lưu trữ ảnh", health báo down', async () => {
    const down = await buildApp({
      config, storage: new Storage({ ...config.s3, endpoint: 'http://127.0.0.1:9' }), keySet: localKeySet({ keys: [jwk] }),
    });
    const response = await down.inject({ method: 'GET', url: `/media/files/${randomUUID()}/thumb.webp` });
    assert.equal(response.statusCode, 503);
    assert.match(response.json().error.message, /lưu trữ ảnh/);
    assert.equal((await down.inject({ method: 'GET', url: '/health' })).statusCode, 503);
    await down.close();
  });
});
