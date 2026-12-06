import { SHOP_CATEGORY_LABELS } from '@nextshop/contracts';
import type {
  AddressDto, AddressLabel, ApiError, BoostDto, FlashSaleRequestDto, OrderDto, ProductDto, ShopDto, UserDto, VoucherDto,
} from '@nextshop/contracts';
import type { BuyerOrder, FlashSaleRequest, Product, PromotionCampaign, ShippingAddress, ShopVoucher, User } from '@/types';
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

/** Sản phẩm từ core đã có đủ trường hiển thị; đánh giá do web ghép sau. */
export const toUiProduct = (product: ProductDto): Product => product as unknown as Product;

/**
 * Đơn của core sang kiểu BuyerOrder mà giao diện đang dùng.
 * Giá của từng dòng là giá lúc đặt; phí ship hiển thị là phí sau khi trừ freeship.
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
    shippingFee: order.shippingFee - order.shippingDiscount,
    taxFee: 0,
    voucherCode: order.voucherCode ?? undefined,
    commissionRate: order.commissionRate,
    commissionFee: order.commissionFee,
    voucherDiscount: order.discount + order.shippingDiscount || undefined,
    finalPrice: order.total,
    paymentMethod: order.paymentMethod,
    shippingAddress: toUiAddress(order.shippingAddress),
    status: order.status,
    createdAt: formatEventTime(order.createdAt),
    placedAt: order.createdAt,
    checkoutId: order.checkoutId,
    paymentDueAt: order.paymentDueAt ?? undefined,
    deliveryEstimate: order.deliveryEstimate,
    sellerId: order.sellerId,
    shopName: order.shopName,
    note: order.note ?? undefined,
    events: order.events,
    returns: order.returns,
  };
}

export function toUiVoucher(voucher: VoucherDto): ShopVoucher {
  return {
    id: voucher.code,
    code: voucher.code,
    title: voucher.title,
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    minOrderValue: voucher.minOrderValue,
    maxDiscountAmount: voucher.maxDiscountAmount ?? undefined,
    freeshipMaxAmount: voucher.freeshipMaxAmount ?? undefined,
    usageLimit: voucher.usageLimit,
    usedCount: voucher.usedCount,
    startDate: formatDate(voucher.startsAt),
    endDate: formatDate(voucher.endsAt),
    status: voucher.status,
    shopName: voucher.shopName ?? undefined,
  };
}

export function toUiFlashSale(request: FlashSaleRequestDto): FlashSaleRequest {
  return {
    id: request.id,
    shopName: request.shopName,
    productId: request.productId,
    productTitle: request.productTitle,
    productImage: request.productImage ?? undefined,
    slotName: request.slotName,
    originalPrice: request.originalPrice,
    discountPercent: request.discountPercent,
    flashPrice: request.flashPrice,
    quantityCommitted: request.quantityCommitted,
    soldCount: request.soldCount,
    status: request.status,
    rejectReason: request.rejectReason ?? undefined,
    sellerId: request.sellerId,
    createdAt: formatDate(request.createdAt),
  };
}

/** Chiến dịch đẩy top; số liệu hiển thị/click chưa được thu thập nên để 0. */
export function toUiBoost(boost: BoostDto): PromotionCampaign {
  return {
    id: boost.productId,
    productId: boost.productId,
    productTitle: boost.productTitle,
    productImage: boost.productImage ?? undefined,
    type: 'BOOST_TOP',
    budgetDaily: boost.budgetDaily,
    spentAmount: 0,
    impressionsCount: 0,
    clicksCount: 0,
    ordersCount: 0,
    revenue: 0,
    status: boost.status,
    startDate: formatDate(boost.startedAt),
    sellerId: boost.sellerId,
    shopName: boost.shopName,
  };
}
