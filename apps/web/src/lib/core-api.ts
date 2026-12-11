import { SHOP_CATEGORY_LABELS } from '@nextshop/contracts';
import type {
  AddressDto, AddressLabel, ApiError, OrderDto, ShopDto, UserDto,
} from '@nextshop/contracts';
import type { BuyerOrder, Product, ShippingAddress, User } from '@/types';
import { formatEventTime } from '@/utils/order-ops';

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

/** Ngày dd/mm/yyyy theo giờ Việt Nam. */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });

/** User của core kèm gian hàng (với người bán) sang kiểu User của giao diện. */
export function toUiUser(user: UserDto, shop: ShopDto | null = null): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone ?? undefined,
    shopInfo: shop ? {
      shopName: shop.shopName,
      description: shop.description ?? undefined,
      category: SHOP_CATEGORY_LABELS[shop.category] ?? shop.category,
      pickupAddress: shop.pickupAddress ?? undefined,
      openTime: shop.openTime,
      closeTime: shop.closeTime,
      isApproved: true,
      rating: shop.rating,
      joinedDate: formatDate(shop.joinedAt),
    } : undefined,
  };
}

/**
 * Đơn của core sang kiểu BuyerOrder mà giao diện đang dùng.
 * Giá của từng dòng là giá lúc đặt. Tổng tiền = tiền hàng + phí vận chuyển - giảm giá (gồm cả phần giảm phí vận chuyển).
 */
export function toUiOrder(order: OrderDto): BuyerOrder {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    items: order.items.map(item => ({
      product: {
        ...(item.product as unknown as Product),
        id: item.productId,
        title: item.title,
        image: item.image ?? undefined,
        price: item.unitPrice,
      },
      quantity: item.quantity,
      selectedVariant: item.variant ?? undefined,
    })),
    totalPrice: order.subtotal,
    shippingFee: order.shippingFee,
    voucherCode: order.voucherCode ?? undefined,
    commissionRate: order.commissionRate,
    commissionFee: order.commissionFee,
    goodsDiscount: order.discount,
    voucherDiscount: order.discount + order.shippingDiscount || undefined,
    finalPrice: order.total,
    paymentMethod: order.paymentMethod,
    shippingAddress: toUiAddress(order.shippingAddress),
    status: order.status,
    createdAt: formatEventTime(order.createdAt),
    placedAt: order.createdAt,
    checkoutId: order.checkoutId,
    paymentDueAt: order.paymentDueAt ?? undefined,
    paidAt: order.paidAt ?? undefined,
    refund: order.refund ?? undefined,
    shipment: order.shipment ?? undefined,
    deliveryEstimate: order.deliveryEstimate,
    sellerId: order.sellerId,
    shopName: order.shopName,
    note: order.note ?? undefined,
    events: order.events,
    returns: order.returns,
  };
}
