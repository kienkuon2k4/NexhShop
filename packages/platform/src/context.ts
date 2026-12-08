import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Ngữ cảnh của việc đang xử lý (một request HTTP hoặc một sự kiện), đi theo mọi lời gọi async bên trong.
 * correlationId nối một luồng nghiệp vụ xuyên service: gateway đặt x-request-id → service ghi vào log, gửi kèm khi
 * gọi API nội bộ, ghi vào sự kiện phát ra → service nhận sự kiện xử lý trong cùng correlationId.
 */
export type RequestContext = { correlationId: string };

const storage = new AsyncLocalStorage<RequestContext>();

export const currentContext = () => storage.getStore();
export const correlationId = () => storage.getStore()?.correlationId;

export function runWithContext<T>(context: RequestContext, run: () => T): T {
  return storage.run(context, run);
}

/** Header mang correlation id giữa các service (cùng tên header gateway dùng cho mã request). */
export const CORRELATION_HEADER = 'x-request-id';
/** Mã hợp lệ nhận từ bên ngoài: chữ, số, gạch, tối đa 100 ký tự (chặn log injection). */
export const CORRELATION_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;
