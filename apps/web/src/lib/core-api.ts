import type { AddressDto, AddressLabel, ApiError, UserDto } from '@nextshop/contracts';
import type { ShippingAddress, User } from '@/types';
import { INITIAL_USERS } from '@/data/demo-accounts';

/** Lỗi từ core API, message đã ở dạng hiển thị được cho người dùng. */
export class CoreApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Gọi core API qua rewrite /api/v1 của Next.js; cookie phiên đi kèm tự động vì cùng origin. */
export async function coreApi<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      // Chỉ gửi content-type khi có body: Fastify từ chối body rỗng mang content-type JSON.
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new CoreApiError(0, 'NETWORK', 'Không kết nối được máy chủ. Vui lòng thử lại.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as ApiError | null)?.error;
    throw new CoreApiError(
      response.status,
      error?.code ?? 'UNKNOWN',
      error?.message ?? 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.',
    );
  }
  return data as T;
}

// ---- Chuyển đổi giữa dữ liệu core và kiểu UI hiện có ----

const LABEL_TO_UI: Record<AddressLabel, ShippingAddress['label']> = {
  HOME: 'NHÀ RIÊNG',
  WORK: 'CƠ QUAN',
  OTHER: 'KHÁC',
};
const LABEL_FROM_UI: Record<ShippingAddress['label'], AddressLabel> = {
  'NHÀ RIÊNG': 'HOME',
  'CƠ QUAN': 'WORK',
  'KHÁC': 'OTHER',
};

export const toUiAddress = (address: AddressDto): ShippingAddress => ({ ...address, label: LABEL_TO_UI[address.label] });

/** Chỉ gửi các trường server nhận (không gửi id). */
export const toAddressInput = (address: Omit<ShippingAddress, 'id'>) => ({
  receiverName: address.receiverName,
  phone: address.phone,
  addressLine: address.addressLine,
  ward: address.ward,
  district: address.district,
  city: address.city,
  label: LABEL_FROM_UI[address.label],
  isDefault: address.isDefault,
});

/**
 * User của core chưa có thông tin gian hàng (module shop làm ở lát sau),
 * nên tạm ghép shopInfo từ dữ liệu demo theo id.
 */
export function toUiUser(user: UserDto): User {
  const demo = Object.values(INITIAL_USERS).find(candidate => candidate.id === user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone ?? undefined,
    shopInfo: demo?.shopInfo,
  };
}
