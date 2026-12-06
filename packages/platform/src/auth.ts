import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JSONWebKeySet, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { userRoleSchema, type UserDto, type UserRole } from '@nextshop/contracts';
import { forbidden, unauthorized } from './http.ts';

/**
 * Token nội bộ: identity ký (ES256), gateway gắn vào request đi xuống service, service xác minh bằng JWKS.
 * Trình duyệt không bao giờ thấy token này; nó chỉ giữ cookie phiên httpOnly.
 */
/** Cookie phiên httpOnly của trình duyệt: identity cấp, gateway đổi lấy token nội bộ. */
export const SESSION_COOKIE = 'nextshop_session';
export const JWT_ISSUER = 'nextshop-identity';
export const JWT_AUDIENCE = 'nextshop-services';
export const JWT_ALGORITHM = 'ES256';

declare module 'fastify' {
  interface FastifyRequest {
    user: UserDto | null;
  }
}

export type KeySet = JWTVerifyGetKey;

/** JWKS lấy từ identity, có cache; gặp kid lạ (identity đổi khóa) thì tải lại. */
export const remoteKeySet = (jwksUrl: string): KeySet =>
  createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 30_000, cacheMaxAge: 10 * 60_000, timeoutDuration: 3000 });

export const localKeySet = (jwks: JSONWebKeySet): KeySet => createLocalJWKSet(jwks);

/** Claims của token: thông tin người dùng mà các service cần, đủ để không phải hỏi lại identity. */
export const claimsFromUser = (user: UserDto) => ({
  email: user.email, name: user.name, role: user.role, phone: user.phone,
});

export function userFromClaims(payload: JWTPayload): UserDto | null {
  const role = userRoleSchema.safeParse(payload.role);
  if (!payload.sub || typeof payload.email !== 'string' || typeof payload.name !== 'string' || !role.success) return null;
  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    role: role.data,
    phone: typeof payload.phone === 'string' ? payload.phone : null,
  };
}

export async function verifyUserToken(token: string, keySet: KeySet): Promise<UserDto | null> {
  const { payload } = await jwtVerify(token, keySet, {
    issuer: JWT_ISSUER, audience: JWT_AUDIENCE, algorithms: [JWT_ALGORITHM],
  });
  return userFromClaims(payload);
}

/**
 * Gắn request.user từ header `Authorization: Bearer <jwt>` do gateway đặt.
 * Token sai/hết hạn coi như khách (route cần đăng nhập sẽ trả 401), để lỗi khóa không làm hỏng trang công khai.
 */
export function registerJwtAuthentication(app: FastifyInstance, keySet: KeySet) {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async request => {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return;
    try {
      request.user = await verifyUserToken(header.slice(7), keySet);
    } catch (error) {
      request.log.warn({ err: error }, 'Token người dùng không hợp lệ');
    }
  });
}

export function requireUser(request: FastifyRequest): UserDto {
  if (!request.user) throw unauthorized();
  return request.user;
}

/** preHandler kiểm tra quyền. */
export const requireRole = (...roles: UserRole[]) => async (request: FastifyRequest) => {
  const user = requireUser(request);
  if (!roles.includes(user.role)) throw forbidden();
};
