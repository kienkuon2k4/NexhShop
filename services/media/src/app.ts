import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { z } from 'zod';
import {
  MEDIA_MAX_BYTES, createUploadRequestSchema, type MediaImageDto, type UploadTicketDto,
} from '@nextshop/contracts';
import { registerJwtAuthentication, remoteKeySet, requireRole, requireUser, type KeySet } from '@nextshop/platform/auth';
import { AppError, errorHandler, notFound } from '@nextshop/platform/http';
import type { Config } from './config.ts';
import { processImage } from './images.ts';
import type { Storage } from './storage.ts';

export type AppDeps = { config: Config; storage: Storage; keySet?: KeySet };

const UPLOAD_TTL_SECONDS = 10 * 60;
const uploadParams = z.object({ id: z.uuid('Mã tải lên không hợp lệ.') });
const fileParams = z.object({ id: z.uuid(), file: z.enum(['display.webp', 'thumb.webp']) });

// incoming/: file gốc trình duyệt vừa PUT (chưa kiểm tra). images/: ảnh đã xử lý, công khai.
const incomingKey = (userId: string, id: string) => `incoming/${encodeURIComponent(userId)}/${id}`;
const imageKey = (id: string, file: 'display.webp' | 'thumb.webp') => `images/${id}/${file}`;

/**
 * Service media: tải ảnh sản phẩm lên kho S3 bằng presigned URL và tạo thumbnail.
 * 1. POST /media/uploads (người bán/quản trị viên): nhận vé PUT thẳng lên kho, hạn 10 phút.
 * 2. Trình duyệt PUT file lên kho (không đi qua server).
 * 3. POST /media/uploads/:id/complete: kiểm tra file là ảnh thật, tạo bản hiển thị + thumbnail, trả URL.
 * Ảnh đã xử lý được phát lại ở GET /media/files/:id/(display|thumb).webp (công khai, cache lâu).
 */
export async function buildApp({ config, storage, keySet }: AppDeps) {
  const app = Fastify({ logger: config.env === 'test' ? false : { level: config.logLevel }, bodyLimit: 16 * 1024 });
  app.setErrorHandler(errorHandler);
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));

  const publicUrl = (id: string, file: 'display.webp' | 'thumb.webp') => `${config.publicUrl}/${id}/${file}`;
  const toDto = (id: string, width: number, height: number): MediaImageDto => ({
    id, url: publicUrl(id, 'display.webp'), thumbnailUrl: publicUrl(id, 'thumb.webp'), width, height,
  });

  app.get('/health', async (_request, reply) => {
    const up = await storage.healthy();
    return reply.status(up ? 200 : 503).send({ status: up ? 'ok' : 'degraded', storage: up ? 'up' : 'down' });
  });

  const uploader = { preHandler: requireRole('SELLER', 'ADMIN') };

  app.post('/media/uploads', uploader, async (request, reply): Promise<UploadTicketDto> => {
    const user = requireUser(request);
    const { contentType, size } = createUploadRequestSchema.parse(request.body);
    const uploadId = randomUUID();
    const uploadUrl = await storage.presignPut(incomingKey(user.id, uploadId), contentType, size, UPLOAD_TTL_SECONDS);
    reply.status(201);
    return {
      uploadId, uploadUrl, method: 'PUT', headers: { 'Content-Type': contentType },
      expiresAt: new Date(Date.now() + UPLOAD_TTL_SECONDS * 1000).toISOString(),
    };
  });

  app.post('/media/uploads/:id/complete', uploader, async (request): Promise<{ image: MediaImageDto }> => {
    const user = requireUser(request);
    const { id } = uploadParams.parse(request.params);
    const source = incomingKey(user.id, id);
    const head = await storage.head(source);
    if (!head) {
      // Gọi lại sau khi đã xử lý xong (mạng chập chờn): trả lại ảnh đã tạo.
      const done = await storage.head(imageKey(id, 'display.webp'));
      if (done) {
        const meta = await processedSize(id);
        return { image: toDto(id, meta.width, meta.height) };
      }
      throw new AppError(404, 'UPLOAD_NOT_FOUND', 'Không tìm thấy file vừa tải lên. Vui lòng chọn ảnh và tải lại.');
    }
    if (head.size > MEDIA_MAX_BYTES) {
      await storage.remove(source);
      throw new AppError(413, 'FILE_TOO_LARGE', 'Ảnh tối đa 5 MB.');
    }
    const processed = await processImage(await storage.read(source, MEDIA_MAX_BYTES)).catch(async error => {
      if (error instanceof AppError) await storage.remove(source);
      throw error;
    });
    await storage.put(imageKey(id, 'thumb.webp'), processed.thumb, 'image/webp');
    await storage.put(imageKey(id, 'display.webp'), processed.display, 'image/webp');
    await storage.remove(source);
    return { image: toDto(id, processed.width, processed.height) };
  });

  async function processedSize(id: string) {
    const { default: sharp } = await import('sharp');
    const object = await storage.read(imageKey(id, 'display.webp'), MEDIA_MAX_BYTES);
    const meta = await sharp(object).metadata();
    return { width: meta.width ?? 0, height: meta.height ?? 0 };
  }

  // Ảnh công khai (không cần đăng nhập); id ngẫu nhiên nên không dò được ảnh chưa dùng.
  app.get('/media/files/:id/:file', async (request, reply) => {
    const { id, file } = fileParams.parse(request.params);
    const object = await storage.get(imageKey(id, file));
    if (!object) throw notFound('ảnh');
    if (object.etag && request.headers['if-none-match'] === object.etag) {
      object.body.destroy();
      return reply.status(304).send();
    }
    reply.header('content-type', 'image/webp');
    reply.header('content-length', object.contentLength);
    reply.header('cache-control', 'public, max-age=31536000, immutable');
    reply.header('x-content-type-options', 'nosniff');
    if (object.etag) reply.header('etag', object.etag);
    return reply.send(object.body);
  });

  return app;
}
