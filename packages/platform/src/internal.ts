import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { AppError, serviceUnavailable } from './http.ts';

/**
 * API nội bộ giữa các service (/internal/*): gateway không định tuyến các đường dẫn này ra ngoài,
 * và service còn kiểm tra khóa nội bộ để một container khác trong mạng không gọi tùy tiện được.
 */
export const INTERNAL_KEY_HEADER = 'x-internal-key';
export const INTERNAL_PREFIX = '/internal/';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** preHandler: sai khóa trả 404 như thể route không tồn tại. */
export const requireInternalKey = (key: string) => {
  const expected = digest(key);
  return async (request: FastifyRequest) => {
    const given = request.headers[INTERNAL_KEY_HEADER];
    if (typeof given !== 'string' || !timingSafeEqual(digest(given), expected)) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn.');
    }
  };
};

export type InternalClient = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;

/**
 * Gọi API nội bộ của một service khác. Service không trả lời (tắt, quá 3 giây, lỗi 5xx) thì ném 503
 * với tên dịch vụ, để client biết là tạm thời; lỗi 4xx của service được chuyển nguyên.
 */
export function createInternalClient(options: {
  name: string;
  baseUrl: string;
  key: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): InternalClient {
  const { name, baseUrl, key, fetch: fetchImpl = fetch, timeoutMs = 3000 } = options;
  const base = baseUrl.replace(/\/+$/, '');
  return async <T>(method: 'GET' | 'POST', path: string, body?: unknown) => {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: { [INTERNAL_KEY_HEADER]: key, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw serviceUnavailable(name);
    }
    const data = await response.json().catch(() => null) as { error?: { code: string; message: string } } | null;
    if (response.status >= 500 || !data) throw serviceUnavailable(name);
    if (!response.ok) {
      throw new AppError(response.status, data.error?.code ?? 'UPSTREAM_ERROR', data.error?.message ?? 'Yêu cầu không hợp lệ.');
    }
    return data as T;
  };
}
