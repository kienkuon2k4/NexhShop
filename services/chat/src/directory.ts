import { internalApi, type UserDto } from '@nextshop/contracts';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';

/**
 * Thông tin hiển thị kèm hội thoại: tên, email, vai trò (identity) và tên shop của người bán (core).
 * Chat không đọc database của service khác mà hỏi qua API nội bộ.
 */
export interface Directory {
  findUsers(ids: string[]): Promise<Map<string, UserDto>>;
  /** Tên shop theo id người bán. Core không trả lời thì trả Map rỗng (hội thoại vẫn hiện, chỉ thiếu tên shop). */
  findShopNames(sellerIds: string[]): Promise<Map<string, string>>;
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
  };
}
