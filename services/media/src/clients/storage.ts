import type { Readable } from 'node:stream';
import {
  CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand,
  PutBucketCorsCommand, PutObjectCommand, S3Client, S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { serviceUnavailable } from '@nextshop/platform/http';
import type { Config } from '../config.ts';

export type StoredObject = { body: Readable; contentType: string; contentLength: number; etag?: string };

const isNotFound = (error: unknown) =>
  error instanceof S3ServiceException && (error.$metadata.httpStatusCode === 404 || error.name === 'NoSuchKey' || error.name === 'NotFound');

/**
 * Kho ảnh chuẩn S3. Lỗi kết nối hoặc 5xx của kho thành 503 "lưu trữ ảnh" (tạm gián đoạn).
 * Hai client: một gọi kho qua mạng nội bộ, một chỉ để ký URL cho trình duyệt (địa chỉ trình duyệt truy cập được).
 */
export class Storage {
  private readonly client: S3Client;
  private readonly signer: S3Client;
  readonly bucket: string;

  constructor(s3: Config['s3']) {
    const base = {
      region: s3.region,
      credentials: { accessKeyId: s3.accessKey, secretAccessKey: s3.secretKey },
      forcePathStyle: true,
      // Không tự thêm checksum vào request: URL ký sẵn sẽ chứa checksum của body rỗng và kho từ chối file thật.
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
      responseChecksumValidation: 'WHEN_REQUIRED' as const,
    };
    this.client = new S3Client({ ...base, endpoint: s3.endpoint, maxAttempts: 2 });
    this.signer = new S3Client({ ...base, endpoint: s3.publicEndpoint });
    this.bucket = s3.bucket;
  }

  private async run<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      const status = error instanceof S3ServiceException ? error.$metadata.httpStatusCode ?? 0 : 0;
      if (isNotFound(error) || (status >= 400 && status < 500)) throw error;
      throw Object.assign(serviceUnavailable('lưu trữ ảnh'), { cause: error });
    }
  }

  /** Tạo bucket nếu chưa có và cho phép trình duyệt PUT ảnh từ mọi origin (URL đã ký mới ghi được). */
  async ensureBucket() {
    await this.run(async () => {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      } catch (error) {
        if (!isNotFound(error)) throw error;
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      }
    });
    await this.client.send(new PutBucketCorsCommand({
      Bucket: this.bucket,
      CORSConfiguration: {
        CORSRules: [{ AllowedMethods: ['PUT'], AllowedOrigins: ['*'], AllowedHeaders: ['*'], MaxAgeSeconds: 3600 }],
      },
    })).catch(() => {
      // Kho không hỗ trợ cấu hình CORS qua API (vd. tự cấu hình ở proxy): bỏ qua.
    });
  }

  async healthy() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch {
      return false;
    }
  }

  /** URL ký sẵn để PUT đúng một object, đúng kiểu và kích thước khai báo. */
  presignPut(key: string, contentType: string, size: number, expiresIn: number) {
    return getSignedUrl(this.signer, new PutObjectCommand({
      Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: size,
    }), { expiresIn, signableHeaders: new Set(['content-type', 'content-length']) });
  }

  async head(key: string): Promise<{ size: number; contentType?: string } | null> {
    return this.run(async () => {
      try {
        const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
        return { size: head.ContentLength ?? 0, contentType: head.ContentType };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    });
  }

  async read(key: string, maxBytes: number): Promise<Buffer> {
    const object = await this.get(key);
    if (!object) throw Object.assign(new Error('Không tìm thấy object'), { code: 'NoSuchKey' });
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of object.body) {
      total += chunk.length;
      if (total > maxBytes) {
        object.body.destroy();
        throw Object.assign(new Error('File vượt quá kích thước cho phép'), { code: 'TOO_LARGE' });
      }
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  }

  async get(key: string): Promise<StoredObject | null> {
    return this.run(async () => {
      try {
        const object = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
        return {
          body: object.Body as Readable,
          contentType: object.ContentType ?? 'application/octet-stream',
          contentLength: object.ContentLength ?? 0,
          etag: object.ETag,
        };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.run(() => this.client.send(new PutObjectCommand({
      Bucket: this.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable',
    })));
  }

  async remove(key: string) {
    await this.run(() => this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })));
  }
}
