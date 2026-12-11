import { internalApi, type ChatProductDto, type UserDto } from '@nextshop/contracts';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';

export type ProductCard = ChatProductDto & { sellerId: string };

/**
 * Thông tin kèm hội thoại: tên, email, vai trò (identity); tên shop và sản phẩm đang hỏi (core).
 * Chat không đọc database của service khác mà hỏi qua API nội bộ.
 */
export interface Directory {
  findUsers(ids: string[]): Promise<Map<string, UserDto>>;
  /** Tên shop theo id người bán. Core không trả lời thì trả Map rỗng (hội thoại vẫn hiện, chỉ thiếu tên shop). */
  findShopNames(sellerIds: string[]): Promise<Map<string, string>>;
  /** Người này có gian hàng không. Core không trả lời thì ném 503. */
  shopExists(sellerId: string): Promise<boolean>;
  /** Sản phẩm đang bán; null nếu không có hoặc đã ngừng bán. Core không trả lời thì ném 503. */
  findProduct(id: string): Promise<ProductCard | null>;
}

export function httpDirectory(identity: InternalClient, core: InternalClient, warn: (error: unknown) => void = () => {}): Directory {
  return {
    async findUsers(ids) {
      const unique = [...new Set(ids)];
      if (!unique.length) return new Map();
      const { users } = await callInternal(identity, internalApi.usersLookup, { body: { ids: unique } });
      return new Map(users.map(user => [user.id, user]));
    },
    async findShopNames(sellerIds) {
      const unique = [...new Set(sellerIds)];
      if (!unique.length) return new Map();
      try {
        const { shops } = await callInternal(core, internalApi.shopsLookup, { body: { sellerIds: unique } });
        return new Map(shops.map(shop => [shop.sellerId, shop.shopName]));
      } catch (error) {
        warn(error);
        return new Map();
      }
    },
    async shopExists(sellerId) {
      const { shops } = await callInternal(core, internalApi.shopsLookup, { body: { sellerIds: [sellerId] } });
      return shops.length > 0;
    },
    async findProduct(id) {
      const { products } = await callInternal(core, internalApi.productsLookup, { body: { ids: [id] } });
      return products[0] ?? null;
    },
  };
}
