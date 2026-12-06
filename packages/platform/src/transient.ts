/**
 * Lỗi do hạ tầng tạm thời không dùng được (Postgres/Redis khởi động lại, mất mạng, hết kết nối),
 * không phải do dữ liệu hay nghiệp vụ. Thử lại sau là được: API trả 503, consumer thử lại mà không đẩy vào DLQ.
 */
const NETWORK_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);
// Mã SQLSTATE: 08xxx mất kết nối; 57P01..57P03 Postgres đang tắt/khởi động; 53300 hết kết nối.
const PG_TRANSIENT = /^(08...|57P0[123]|53300)$/;
const REDIS_ERRORS = new Set(['ClientClosedError', 'ClientOfflineError', 'SocketClosedUnexpectedlyError', 'ConnectionTimeoutError', 'SocketTimeoutError']);
const MESSAGES = [
  'Connection terminated',
  'timeout exceeded when trying to connect',
  'Client has encountered a connection error and is not queryable',
  'Client was closed and is not queryable',
];

export function isTransientError(error: unknown, depth = 0): boolean {
  if (!(error instanceof Error) || depth > 3) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && (NETWORK_CODES.has(code) || PG_TRANSIENT.test(code))) return true;
  if (REDIS_ERRORS.has(error.constructor.name)) return true;
  // Service khác báo tạm gián đoạn (createInternalClient ném 503 SERVICE_UNAVAILABLE).
  if ((error as { status?: unknown }).status === 503 && code === 'SERVICE_UNAVAILABLE') return true;
  if (MESSAGES.some(message => error.message.startsWith(message))) return true;
  if (error instanceof AggregateError && error.errors.some(inner => isTransientError(inner, depth + 1))) return true;
  return isTransientError(error.cause, depth + 1);
}
