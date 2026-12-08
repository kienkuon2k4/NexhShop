import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SHOP_APPROVED, shopApprovedPayloadSchema } from '@nextshop/contracts';
import type { Db } from '@nextshop/platform/db';
import { notFound, unauthorized } from '@nextshop/platform/http';
import { requireInternalKey } from '@nextshop/platform/internal';
import type { EventHandler } from '@nextshop/platform/messaging';
import * as repo from '../data/repository.ts';
import type { SessionStore } from '../data/sessions.ts';
import type { TokenIssuer } from '../domain/tokens.ts';

type InternalDeps = { db: Db; sessions: SessionStore; tokens: TokenIssuer; internalApiKey: string };

const sessionTokenSchema = z.object({ sessionToken: z.string().min(1).max(200) });
const lookupSchema = z.object({ ids: z.array(z.string().min(1).max(200)).max(500) });

/** Khóa công khai để các service xác minh token nội bộ. */
export async function jwksRoutes(app: FastifyInstance, { tokens }: { tokens: TokenIssuer }) {
  app.get('/.well-known/jwks.json', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    return tokens.jwks();
  });
}

/** API chỉ dành cho gateway và các service khác (cần khóa nội bộ). */
export async function internalRoutes(app: FastifyInstance, { db, sessions, tokens, internalApiKey }: InternalDeps) {
  app.addHook('preHandler', requireInternalKey(internalApiKey));

  // Gateway đổi cookie phiên của trình duyệt lấy token ngắn hạn. Mỗi lần đổi cũng gia hạn phiên.
  app.post('/internal/session-token', async request => {
    const { sessionToken } = sessionTokenSchema.parse(request.body);
    const session = await sessions.resolve(sessionToken);
    const user = session ? await repo.findUserById(db, session.userId) : null;
    if (!user) throw unauthorized();
    return { token: await tokens.sign(user), expiresIn: tokens.expiresInSeconds };
  });

  // Tên, email, vai trò để service khác hiển thị (người nộp hồ sơ, người gửi tin nhắn...).
  app.post('/internal/users/lookup', async request => {
    const { ids } = lookupSchema.parse(request.body);
    return { users: [...(await repo.findUsersByIds(db, ids)).values()] };
  });

  // Địa chỉ nhận hàng của một người dùng (chụp lại vào đơn khi đặt hàng).
  app.get<{ Params: { userId: string; addressId: string } }>('/internal/users/:userId/addresses/:addressId', async request => {
    const { userId, addressId } = request.params;
    const address = (await repo.listAddresses(db, userId)).find(entry => entry.id === addressId);
    if (!address) throw notFound('địa chỉ');
    return { address };
  });
}

/** Sự kiện identity nhận từ service khác. */
export const eventHandlers: Record<string, EventHandler> = {
  // Shop được duyệt: cấp quyền SELLER. Chỉ nâng từ CUSTOMER, không hạ quyền ADMIN.
  [SHOP_APPROVED]: async (event, client) => {
    const { sellerId } = shopApprovedPayloadSchema.parse(event.payload);
    const { rows } = await client.query<{ role: string }>(`SELECT role FROM identity.users WHERE id = $1 FOR UPDATE`, [sellerId]);
    if (!rows[0]) throw notFound(`tài khoản ${sellerId}`);
    if (rows[0].role === 'CUSTOMER') await repo.setUserRole(client, sellerId, 'SELLER');
  },
};
