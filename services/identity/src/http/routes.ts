import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  addressInputSchema,
  changePasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  updateProfileRequestSchema,
} from '@nextshop/contracts';
import type { Config } from '../config.ts';
import type { Db } from '@nextshop/platform/db';
import { requireUser } from '@nextshop/platform/auth';
import { AppError } from '@nextshop/platform/http';
import { getDummyHash, hashPassword, verifyPassword } from '../domain/passwords.ts';
import * as repo from '../data/repository.ts';
import { LoginThrottle, SESSION_COOKIE, SessionStore } from '../data/sessions.ts';

declare module 'fastify' {
  interface FastifyRequest {
    sessionToken: string | null;
    sessionPersistent: boolean;
  }
}

export type IdentityDeps = {
  config: Config;
  db: Db;
  sessions: SessionStore;
  throttle: LoginThrottle;
};

/**
 * Gắn request.user từ cookie phiên. Identity là service duy nhất đọc cookie phiên;
 * service khác nhận người dùng qua token nội bộ do gateway đổi từ phiên này (xem http/internal.ts).
 */
export function registerAuthentication(app: FastifyInstance, { db, sessions }: IdentityDeps) {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionToken', null);
  app.decorateRequest('sessionPersistent', true);
  app.addHook('onRequest', async request => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const session = await sessions.resolve(token);
    if (!session) return;
    request.sessionToken = token;
    request.sessionPersistent = session.persistent;
    request.user = await repo.findUserById(db, session.userId);
  });
}

/**
 * Tạo phiên đăng nhập mới và đặt cookie phiên. `persistent: false` (bỏ chọn "Ghi nhớ đăng nhập"):
 * cookie không có Max-Age nên mất khi đóng trình duyệt, phía server phiên cũng ngắn hơn.
 */
export async function startSession(
  reply: FastifyReply,
  { config, sessions }: Pick<IdentityDeps, 'config' | 'sessions'>,
  userId: string,
  { persistent = true }: { persistent?: boolean } = {},
) {
  const token = await sessions.create(userId, { persistent });
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    ...(persistent ? { maxAge: config.sessionTtlSeconds } : {}),
  });
}

/**
 * Bắt nhập lại mật khẩu trước thao tác nhạy cảm (đổi mật khẩu, đổi email). Sai thì tính vào bộ đếm khóa đăng nhập,
 * để kẻ chiếm được phiên không dò được mật khẩu.
 */
export async function confirmPassword(request: FastifyRequest, { db, throttle }: IdentityDeps, password: string) {
  const { id, email } = requireUser(request);
  if (await throttle.isBlocked(email, request.ip)) {
    throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }
  const stored = await repo.findPasswordHash(db, id);
  if (!stored || stored === repo.NO_PASSWORD) {
    throw new AppError(409, 'PASSWORD_NOT_SET',
      'Tài khoản đăng nhập bằng Google chưa có mật khẩu. Hãy dùng "Quên mật khẩu" để tạo mật khẩu qua email.');
  }
  if (!await verifyPassword(password, stored)) {
    await throttle.recordFailure(email, request.ip);
    throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.');
  }
  await throttle.reset(email, request.ip);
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
    const { email, password, remember } = loginRequestSchema.parse(request.body);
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
    await startSession(reply, deps, credentials.id, { persistent: remember });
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

  /** Đổi mật khẩu: thu hồi mọi phiên khác, thiết bị hiện tại nhận phiên mới. */
  app.post('/me/password', async (request, reply) => {
    const user = requireUser(request);
    const { currentPassword, newPassword } = changePasswordRequestSchema.parse(request.body);
    await confirmPassword(request, deps, currentPassword);
    await repo.setPasswordHash(db, user.id, await hashPassword(newPassword));
    await sessions.revokeAll(user.id);
    await startSession(reply, deps, user.id, { persistent: request.sessionPersistent });
    request.log.info({ userId: user.id }, 'Đã đổi mật khẩu');
    return { user };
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
