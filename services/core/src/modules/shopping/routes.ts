import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { changeCartRequestSchema, mergeCartRequestSchema, type CartDto, type WishlistDto } from '@nextshop/contracts';
import { requireUser } from '@nextshop/platform/auth';
import type { Db } from '../../data/db.ts';
import * as repo from './repository.ts';

const productParams = z.object({ productId: z.string().min(1).max(100) });

/** Giỏ hàng và sản phẩm yêu thích của người đăng nhập, dùng chung cho mọi thiết bị. */
export async function shoppingRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/me/cart', async (request): Promise<CartDto> => ({ lines: await repo.readCart(db, requireUser(request).id) }));

  app.post('/me/cart/merge', async (request): Promise<CartDto> => {
    const user = requireUser(request);
    const { lines } = mergeCartRequestSchema.parse(request.body);
    return { lines: await repo.mergeCart(db, user.id, lines) };
  });

  app.patch('/me/cart', async (request): Promise<CartDto> => {
    const user = requireUser(request);
    const { changes } = changeCartRequestSchema.parse(request.body);
    return { lines: await repo.changeCart(db, user.id, changes) };
  });

  app.get('/me/wishlist', async (request): Promise<WishlistDto> => ({
    products: await repo.listWishlist(db, requireUser(request).id),
  }));

  app.put('/me/wishlist/:productId', async (request, reply) => {
    const user = requireUser(request);
    await repo.addToWishlist(db, user.id, productParams.parse(request.params).productId);
    return reply.status(204).send();
  });

  app.delete('/me/wishlist/:productId', async (request, reply) => {
    const user = requireUser(request);
    await repo.removeFromWishlist(db, user.id, productParams.parse(request.params).productId);
    return reply.status(204).send();
  });
}
