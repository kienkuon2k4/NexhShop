import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  addressInputSchema,
  loginRequestSchema,
  registerRequestSchema,
  updateProfileRequestSchema,
  type UserDto,
  type UserRole,
} from '@nextshop/contracts';
import type { Config } from '../../config.ts';
import type { Db } from '../../db.ts';
import { AppError, forbidden, unauthorized } from '../../http/errors.ts';
import { getDummyHash, hashPassword, verifyPassword } from './passwords.ts';
import * as repo from './repository.ts';
import { LoginThrottle, SESSION_COOKIE, SessionStore } from './sessions.ts';

declare module 'fastify' {
  interface FastifyRequest {
    user: UserDto | null;
    sessionToken: string | null;
  }
}

export type IdentityDeps = {
  config: Config;
  db: Db;
  sessions: SessionStore;
  throttle: LoginThrottle;
};

/** Gắn request.user từ cookie phiên. Đăng ký ở cấp app để mọi module dùng được. */
export function registerAuthentication(app: FastifyInstance, { db, sessions }: IdentityDeps) {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionToken', null);
  app.addHook('onRequest', async request => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const userId = await sessions.resolve(token);
    if (!userId) return;
    request.sessionToken = token;
    request.user = await repo.findUserById(db, userId);
  });
}

export function requireUser(request: FastifyRequest): UserDto {
  if (!request.user) throw unauthorized();
  return request.user;
}

/** preHandler kiểm tra quyền, dùng cho route của các module khác. */
export const requireRole = (...roles: UserRole[]) => async (request: FastifyRequest) => {
  const user = requireUser(request);
  if (!roles.includes(user.role)) throw forbidden();
};

/** Tạo phiên đăng nhập mới và đặt cookie phiên. */
export async function startSession(reply: FastifyReply, { config, sessions }: Pick<IdentityDeps, 'config' | 'sessions'>, userId: string) {
  const token = await sessions.create(userId);
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionTtlSeconds,
  });
}

export async function identityRoutes(app: FastifyInstance, deps: IdentityDeps) {
  const { db, sessions, throttle } = deps;

  app.post('/auth/register', async (request, reply) => {
    const input = registerRequestSchema.parse(request.body);
    const user = await repo.createUser(db, {
      email: input.email,
      name: input.name ?? input.email.split('@')[0],
      passwordHash: await hashPassword(input.password),
    });
    await startSession(reply, deps, user.id);
    return reply.status(201).send({ user });
  });

  app.post('/auth/login', async (request, reply) => {
    const { email, password } = loginRequestSchema.parse(request.body);
    if (await throttle.isBlocked(email, request.ip)) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
    }
    const credentials = await repo.findCredentialsByEmail(db, email);
    const valid = await verifyPassword(password, credentials?.password_hash ?? await getDummyHash());
    if (!credentials || !valid) {
      await throttle.recordFailure(email, request.ip);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
    }
    await throttle.reset(email, request.ip);
    await startSession(reply, deps, credentials.id);
    return { user: await repo.findUserById(db, credentials.id) };
  });

  app.post('/auth/logout', async (request, reply) => {
    if (request.sessionToken) await sessions.destroy(request.sessionToken);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });

  app.get('/auth/me', async request => ({ user: requireUser(request) }));

  app.patch('/me', async request => {
    const user = requireUser(request);
    const patch = updateProfileRequestSchema.parse(request.body);
    return { user: await repo.updateProfile(db, user.id, patch) };
  });

  app.get('/me/addresses', async request => ({
    addresses: await repo.listAddresses(db, requireUser(request).id),
  }));

  app.post('/me/addresses', async (request, reply) => {
    const user = requireUser(request);
    const addresses = await repo.createAddress(db, user.id, addressInputSchema.parse(request.body));
    return reply.status(201).send({ addresses });
  });

  app.put<{ Params: { id: string } }>('/me/addresses/:id', async request => {
    const user = requireUser(request);
    return { addresses: await repo.updateAddress(db, user.id, request.params.id, addressInputSchema.parse(request.body)) };
  });

  app.post<{ Params: { id: string } }>('/me/addresses/:id/default', async request => {
    const user = requireUser(request);
    return { addresses: await repo.setDefaultAddress(db, user.id, request.params.id) };
  });

  app.delete<{ Params: { id: string } }>('/me/addresses/:id', async request => {
    const user = requireUser(request);
    return { addresses: await repo.deleteAddress(db, user.id, request.params.id) };
  });
}
