import { randomUUID } from 'node:crypto';
import replyFrom from '@fastify/reply-from';
import Fastify, { type FastifyRequest } from 'fastify';
import { SESSION_COOKIE } from '@nextshop/platform/auth';
import { AppError, errorHandler, notFound, serviceUnavailable } from '@nextshop/platform/http';
import { INTERNAL_KEY_HEADER, createInternalClient } from '@nextshop/platform/internal';
import type { RedisClient } from '@nextshop/platform/redis';
import type { Config } from './config.ts';
import { RateLimiter } from './rate-limit.ts';
import { SERVICE_LABELS, isCredentialRequest, isInternalPath, serviceFor, type ServiceName } from './routing.ts';
import { SessionTokenExchanger, type Exchange } from './session-tokens.ts';

export type AppDeps = { config: Config; redis: RedisClient };

const REQUEST_ID = /^[\w.-]{1,64}$/;

// Header do client gửi mà service phía sau tin tưởng: chỉ gateway được đặt.
const STRIPPED_HEADERS = [
  'authorization', INTERNAL_KEY_HEADER, 'x-request-id',
  'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded',
];

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of header?.split(';') ?? []) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim()) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Đường dẫn đã giải mã %xx, để luật định tuyến không bị lách bằng cách mã hóa (/%69nternal/...). */
function pathOf(request: FastifyRequest): string {
  const raw = request.url.split('?')[0];
  let path: string;
  try {
    path = decodeURIComponent(raw);
  } catch {
    throw new AppError(400, 'BAD_REQUEST', 'Đường dẫn không hợp lệ.');
  }
  if (path.split('/').some(segment => segment === '..' || segment === '.') || path.includes('\\')) {
    throw new AppError(400, 'BAD_REQUEST', 'Đường dẫn không hợp lệ.');
  }
  return path;
}

/**
 * API Gateway: cửa vào duy nhất từ web tới các service.
 * - Định tuyến theo đường dẫn (routing.ts); /internal/* không bao giờ được mở ra ngoài.
 * - Request tới service nghiệp vụ: đổi cookie phiên lấy token nội bộ (Authorization: Bearer) và bỏ cookie.
 *   Request tới identity giữ cookie vì identity quản lý phiên.
 * - Giới hạn tần suất theo IP, gắn x-request-id, báo 503 khi service phía sau không trả lời.
 */
export async function buildApp({ config, redis }: AppDeps) {
  const app = Fastify({
    logger: config.env === 'test' ? false : { level: config.logLevel },
    trustProxy: config.trustProxy === false ? false : (_address: string, hop: number) => hop < (config.trustProxy as number),
    requestIdHeader: false,
    genReqId: request => {
      const given = request.headers['x-request-id'];
      return typeof given === 'string' && REQUEST_ID.test(given) ? given : randomUUID();
    },
  });
  app.setErrorHandler(errorHandler);

  // Không đọc body: chuyển nguyên luồng byte cho service (service tự kiểm tra kích thước và nội dung).
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', (_request, payload, done) => done(null, payload));
  await app.register(replyFrom, { disableRequestLogging: true });

  const upstreams: Record<ServiceName, string> = {
    identity: config.identityUrl, ordering: config.orderingUrl, search: config.searchUrl, media: config.mediaUrl, payment: config.paymentUrl,
    notification: config.notificationUrl, core: config.coreUrl,
  };
  const exchanger = new SessionTokenExchanger({
    call: createInternalClient({ name: SERVICE_LABELS.identity, baseUrl: config.identityUrl, key: config.internalApiKey }),
    log: app.log,
  });
  const limiter = new RateLimiter(redis, error => app.log.warn({ err: error }, 'Redis lỗi, tạm bỏ qua giới hạn tần suất'));

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.get('/health', async (_request, reply) => {
    const check = async (url: string) => {
      try {
        return (await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) })).ok ? 'up' : 'down';
      } catch {
        return 'down';
      }
    };
    const names = Object.keys(upstreams) as ServiceName[];
    const states = await Promise.all(names.map(name => check(upstreams[name])));
    const services = Object.fromEntries(names.map((name, index) => [name, states[index]]));
    const ok = states.every(state => state === 'up');
    return reply.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', services });
  });

  app.all('/*', async (request, reply) => {
    const path = pathOf(request);
    if (isInternalPath(path)) throw notFound('đường dẫn');

    const credential = isCredentialRequest(request.method, path);
    const limit = await limiter.hit(credential ? 'auth' : 'all', request.ip,
      credential ? config.authRateLimitPerMinute : config.rateLimitPerMinute);
    reply.header('x-ratelimit-remaining', limit.remaining);
    if (!limit.allowed) {
      reply.header('retry-after', limit.retryAfterSeconds);
      throw new AppError(429, 'RATE_LIMITED', `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${limit.retryAfterSeconds} giây.`);
    }

    const service = serviceFor(path);
    const session = readCookie(request.headers.cookie, SESSION_COOKIE);
    let exchange: Exchange = { token: null, unavailable: false };
    if (service === 'identity') {
      if (session && path === '/auth/logout') exchanger.forget(session);
    } else if (session) {
      exchange = await exchanger.tokenFor(session);
    }
    const { token } = exchange;

    return reply.from(`${upstreams[service]}${request.url}`, {
      timeout: config.upstreamTimeoutMs,
      rewriteRequestHeaders: (_request, headers) => {
        const out: Record<string, string | string[] | undefined> = { ...headers };
        for (const name of STRIPPED_HEADERS) delete out[name];
        out['x-request-id'] = request.id;
        out['x-forwarded-for'] = request.ip;
        if (service !== 'identity') {
          delete out.cookie;
          if (token) out.authorization = `Bearer ${token}`;
        }
        return out;
      },
      // Người đã đăng nhập nhưng identity không trả lời: 401 của service là do thiếu token chứ không phải hết phiên.
      // Trả 503 để web không coi là bị đăng xuất.
      onResponse: (_request, proxied, response) => {
        if (exchange.unavailable && response.statusCode === 401) {
          response.stream.resume();
          const { status, code, message } = serviceUnavailable(SERVICE_LABELS.identity);
          proxied.removeHeader('content-length');
          return proxied.status(status).send({ error: { code, message } });
        }
        return proxied.send(response.stream);
      },
      onError: (failed, { error }) => {
        failed.request.log.warn({ err: error, service }, 'Service không trả lời');
        const { status, code, message } = serviceUnavailable(SERVICE_LABELS[service]);
        failed.status(status).send({ error: { code, message } });
      },
    });
  });

  return app;
}
