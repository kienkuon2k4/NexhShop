import type { AddressDto, UserDto } from '@nextshop/contracts';
import { AppError } from './http/errors.ts';
import type { InternalClient } from '@nextshop/platform/internal';

/**
 * Thông tin người dùng do service identity sở hữu. Core không đọc database của identity mà hỏi qua API nội bộ.
 * Người dùng của request hiện tại đã có sẵn trong token (request.user), không cần hỏi.
 */
export interface UserDirectory {
  /** Tên, email, vai trò theo id; id không tồn tại thì không có trong Map. */
  findUsers(ids: string[]): Promise<Map<string, UserDto>>;
  /** Địa chỉ nhận hàng thuộc đúng người dùng đó, hoặc null. */
  findAddress(userId: string, addressId: string): Promise<AddressDto | null>;
}

export function httpUserDirectory(call: InternalClient): UserDirectory {
  return {
    async findUsers(ids) {
      const unique = [...new Set(ids)];
      if (!unique.length) return new Map();
      const { users } = await call<{ users: UserDto[] }>('POST', '/internal/users/lookup', { ids: unique });
      return new Map(users.map(user => [user.id, user]));
    },
    async findAddress(userId, addressId) {
      try {
        const { address } = await call<{ address: AddressDto }>('GET',
          `/internal/users/${encodeURIComponent(userId)}/addresses/${encodeURIComponent(addressId)}`);
        return address;
      } catch (error) {
        if (error instanceof AppError && error.status === 404) return null;
        throw error;
      }
    },
  };
}
