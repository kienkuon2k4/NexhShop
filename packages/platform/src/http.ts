import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { isTransientError } from './transient.ts';

/** Lỗi nghiệp vụ có chủ đích; message được trả nguyên cho client nên phải an toàn để hiển thị. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'Bạn cần đăng nhập.');
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `Không tìm thấy ${what}.`);
export const serviceUnavailable = (what: string) =>
  new AppError(503, 'SERVICE_UNAVAILABLE', `Dịch vụ ${what} đang tạm gián đoạn. Vui lòng thử lại sau ít phút.`);

export function errorHandler(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    if (error.status >= 500) request.log.warn({ err: error }, error.message);
    return reply.status(error.status).send({ error: { code: error.code, message: error.message, details: error.details } });
  }
  if (error instanceof ZodError) {
    return reply.status(400).send({
      error: {
        code: 'VALIDATION_ERROR',
        message: error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.',
        details: error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })),
      },
    });
  }
  const status = 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
  if (status < 500) {
    // Lỗi do Fastify phát hiện từ request (JSON hỏng, sai content-type...).
    return reply.status(status).send({ error: { code: 'BAD_REQUEST', message: error.message } });
  }
  if (isTransientError(error)) {
    // Postgres/Redis tạm mất: báo 503 để người dùng thử lại, không phải lỗi của hệ thống.
    request.log.warn({ err: error }, 'Hạ tầng tạm gián đoạn');
    return reply.status(503).send({
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Hệ thống đang tạm gián đoạn. Vui lòng thử lại sau ít phút.' },
    });
  }
  request.log.error({ err: error }, 'Lỗi không xử lý được');
  return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.' } });
}
