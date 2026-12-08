import { internalApi, type AddressDto } from '@nextshop/contracts';
import { AppError } from '@nextshop/platform/http';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';

/** Sổ địa chỉ thuộc service identity; ordering chụp địa chỉ vào đơn lúc đặt hàng. */
export interface AddressBook {
  /** Địa chỉ nhận hàng thuộc đúng người dùng đó, hoặc null. Identity không trả lời thì ném 503. */
  findAddress(userId: string, addressId: string): Promise<AddressDto | null>;
}

export function httpAddressBook(call: InternalClient): AddressBook {
  return {
    async findAddress(userId, addressId) {
      try {
        const { address } = await callInternal(call, internalApi.userAddress, { params: { userId, addressId } });
        return address;
      } catch (error) {
        if (error instanceof AppError && error.status === 404) return null;
        throw error;
      }
    },
  };
}
