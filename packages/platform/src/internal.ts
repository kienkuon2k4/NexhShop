import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { InternalEndpoint } from '@nextshop/contracts';
import { CORRELATION_HEADER, correlationId } from './context.ts';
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
        headers: {
          [INTERNAL_KEY_HEADER]: key,
          // Nối log của service được gọi với request gốc.
          ...(correlationId() ? { [CORRELATION_HEADER]: correlationId()! } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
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

/**
 * Gọi một endpoint đã khai báo trong `internalApi` (@nextshop/contracts): body kiểm trước khi gửi, phản hồi kiểm
 * theo hợp đồng và chỉ giữ các trường đã khai báo (bên gọi không vô tình phụ thuộc trường ngoài hợp đồng).
 * Phản hồi sai hợp đồng: 502 CONTRACT_MISMATCH.
 */
export async function callInternal<Params, Body, Response>(
  call: InternalClient,
  endpoint: InternalEndpoint<Params, Body, Response>,
  input: { params?: Params; body?: Body } = {},
): Promise<Response> {
  const body = endpoint.request.safeParse(input.body);
  if (!body.success) {
    throw new Error(`Body gửi ${endpoint.method} ${endpoint.route} không đúng hợp đồng: ${body.error.message}`);
  }
  const data = await call<unknown>(endpoint.method, endpoint.path(input.params as Params), body.data);
  const parsed = endpoint.response.safeParse(data);
  if (!parsed.success) {
    // Chi tiết chỉ vào log (thuộc tính của lỗi), không trả cho trình duyệt.
    throw Object.assign(
      new AppError(502, 'CONTRACT_MISMATCH', `Dịch vụ ${endpoint.provider} trả dữ liệu không đúng hợp đồng.`),
      { contract: { route: endpoint.route, issues: parsed.error.issues } });
  }
  return parsed.data;
}
