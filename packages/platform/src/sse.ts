import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { decodeJwt } from 'jose';

export type EventStream = {
  /** Gửi một sự kiện; `id` để client nối lại gửi Last-Event-ID. Luồng đã đóng thì bỏ qua. */
  send(event: string, data: unknown, id?: string): void;
  close(): void;
  readonly closed: boolean;
  /** Chạy khi luồng đóng (client ngắt, hết hạn, service dừng). */
  onClose(listener: () => void): void;
};

/** Thời điểm token người dùng hết hạn (token đã được xác minh ở onRequest; ở đây chỉ đọc exp). */
function tokenExpiry(request: FastifyRequest) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const exp = decodeJwt(header.slice(7)).exp;
    return exp ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Server-Sent Events cho một service Fastify: một chiều server → trình duyệt, đi qua gateway và rewrite của Next như
 * HTTP thường (WebSocket thì không), EventSource tự nối lại.
 * - nhịp `: ping` đều đặn (ngắn hơn timeout đọc của gateway/proxy);
 * - `Cache-Control: no-transform` để Next không nén (nén gom dữ liệu lại), `X-Accel-Buffering: no` cho nginx;
 * - đóng trước khi token nội bộ hết hạn: client nối lại, gateway cấp token mới (phiên bị thu hồi thì bị 401);
 * - đóng mọi luồng khi service dừng, để server không chờ chúng mãi.
 */
export function eventStreams(app: FastifyInstance, options: { heartbeatMs?: number; maxStreamMs?: number; retryMs?: number } = {}) {
  const { heartbeatMs = 10_000, maxStreamMs = 10 * 60_000, retryMs = 3000 } = options;
  const open = new Set<() => void>();
  app.addHook('preClose', async () => {
    for (const close of [...open]) close();
  });

  return (request: FastifyRequest, reply: FastifyReply): EventStream => {
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'x-request-id': request.id,
    });
    let closed = false;
    const listeners: Array<() => void> = [];
    const write = (chunk: string) => {
      if (!closed) raw.write(chunk);
    };
    write(`retry: ${retryMs}\n\n`);

    const heartbeat = setInterval(() => write(': ping\n\n'), heartbeatMs);
    const expiry = tokenExpiry(request);
    const lifetime = Math.max(1000, Math.min(maxStreamMs, expiry ? expiry - Date.now() - 1000 : maxStreamMs));
    const deadline = setTimeout(() => close(), lifetime);

    function close() {
      if (closed) return;
      closed = true;
      open.delete(close);
      clearInterval(heartbeat);
      clearTimeout(deadline);
      raw.end();
      for (const listener of listeners) {
        try {
          listener();
        } catch (error) {
          request.log.warn({ err: error }, 'Lỗi khi đóng luồng SSE');
        }
      }
    }
    open.add(close);
    raw.on('close', close);

    return {
      send(event, data, id) {
        write(`${id ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      },
      close,
      get closed() {
        return closed;
      },
      onClose(listener) {
        if (closed) listener();
        else listeners.push(listener);
      },
    };
  };
}
