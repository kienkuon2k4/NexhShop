import { z } from 'zod';
import type { ProductVariants } from './catalog.ts';
import type { AddressDto } from './identity.ts';
import { shipmentInputSchema, type ShipmentDto } from './shipping.ts';

// ---------- Đơn hàng của sàn (mỗi đơn thuộc một shop) ----------

/** AWAITING_PAYMENT: đơn trả trước (VietQR, thẻ) đã giữ hàng, chờ người mua thanh toán; quá hạn thì tự hủy. */
export const shopOrderStatusSchema = z.enum(['AWAITING_PAYMENT', 'PENDING', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED']);
export type ShopOrderStatus = z.infer<typeof shopOrderStatusSchema>;

/** Các bước chuyển trạng thái hợp lệ. Đã giao cho vận chuyển thì chỉ hủy được khi giao không thành công (hàng về shop). */
export const ORDER_TRANSITIONS: Record<ShopOrderStatus, readonly ShopOrderStatus[]> = {
  AWAITING_PAYMENT: ['PENDING', 'CANCELLED'],
  PENDING: ['PACKING', 'CANCELLED'],
  PACKING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const paymentMethodSchema = z.enum(['COD', 'VIETQR', 'CARD']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const shippingMethodSchema = z.enum(['EXPRESS_2H', 'STANDARD']);
export type ShippingMethod = z.infer<typeof shippingMethodSchema>;

export const checkoutRequestSchema = z.object({
  /** Do client sinh cho mỗi lần bấm đặt hàng; gửi lại cùng mã không tạo đơn trùng. */
  checkoutId: z.uuid(),
  items: z.array(z.object({
    productId: z.string().min(1).max(100),
    quantity: z.number().int().min(1, 'Số lượng tối thiểu là 1.').max(999, 'Số lượng tối đa là 999.'),
    variant: z.string().trim().max(100).optional(),
  })).min(1, 'Giỏ hàng trống.').max(50, 'Giỏ hàng tối đa 50 dòng sản phẩm.'),
  addressId: z.string().min(1, 'Hãy chọn địa chỉ nhận hàng.'),
  paymentMethod: paymentMethodSchema,
  shippingMethod: shippingMethodSchema.default('EXPRESS_2H'),
  voucherCode: z.string().trim().toUpperCase().max(40).optional(),
  note: z.string().trim().max(500).optional(),
  /** Tổng tiền client đang hiển thị; nếu giá đã đổi, server từ chối để người mua xem lại. */
  expectedTotal: z.number().int().min(0).optional(),
});
export type CheckoutRequest = z.input<typeof checkoutRequestSchema>;

export const updateOrderStatusRequestSchema = z.object({
  status: z.enum(['PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
  note: z.string().trim().max(500).optional(),
  /** Bắt buộc khi bàn giao vận chuyển. */
  shipment: shipmentInputSchema.optional(),
}).refine(({ status, shipment }) => status !== 'SHIPPED' || !!shipment, {
  path: ['shipment'], message: 'Hãy chọn đơn vị vận chuyển.',
});

export const createReturnRequestSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1),
    /** Phân loại đã mua (bỏ trống nếu sản phẩm không có phân loại). */
    variant: z.string().trim().max(100).optional(),
    quantity: z.number().int().min(0),
  })).min(1),
  reason: z.string().trim().min(1, 'Hãy chọn lý do trả hàng.').max(200),
  note: z.string().trim().max(1000).optional(),
});

export const resolveReturnRequestSchema = z.object({
  approve: z.boolean(),
  sellerNote: z.string().trim().max(500).optional(),
});

export type OrderActor = 'BUYER' | 'SELLER' | 'SYSTEM';
export type OrderEventType =
  | 'CREATED'
  | 'STATUS_CHANGED'
  | 'SHIPMENT_UPDATED'
  | 'RETURN_REQUESTED'
  | 'RETURN_APPROVED'
  | 'RETURN_REJECTED'
  | 'RESTOCKED'
  | 'PAYMENT_SUCCEEDED'
  | 'PAYMENT_EXPIRED'
  | 'REFUND_REQUIRED'
  | 'REFUNDED';

export type OrderEventDto = {
  id: string;
  orderId: string;
  type: OrderEventType;
  label: string;
  actor: OrderActor;
  /** Với STATUS_CHANGED là trạng thái mới. */
  status: ShopOrderStatus | null;
  note: string | null;
  at: string;
};

export type ReturnStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED';

export type ReturnItemDto = {
  productId: string;
  title: string;
  image: string | null;
  variant: string | null;
  quantity: number;
  unitPrice: number;
};

export type ReturnDto = {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  items: ReturnItemDto[];
  reason: string;
  note: string | null;
  refundAmount: number;
  /** Sàn đã hoàn tiền xong; null: chưa (hoặc yêu cầu chưa được duyệt). */
  refundedAt: string | null;
  status: ReturnStatus;
  requestedAt: string;
  resolvedAt: string | null;
  sellerNote: string | null;
};

export type OrderItemDto = {
  productId: string;
  title: string;
  image: string | null;
  variant: string | null;
  unitPrice: number;
  quantity: number;
  /** Ảnh chụp dữ liệu hiển thị của sản phẩm lúc đặt. */
  product: Record<string, unknown>;
};

export type OrderDto = {
  id: string;
  orderNumber: string;
  checkoutId: string;
  buyerId: string;
  sellerId: string;
  shopName: string;
  status: ShopOrderStatus;
  paymentMethod: PaymentMethod;
  shippingMethod: ShippingMethod;
  shippingAddress: AddressDto;
  note: string | null;
  subtotal: number;
  shippingFee: number;
  discount: number;
  shippingDiscount: number;
  total: number;
  voucherCode: string | null;
  /** Phí sàn (%) chốt lúc đặt hàng và số tiền phí sàn tính trên tiền hàng. */
  commissionRate: number;
  commissionFee: number;
  deliveryEstimate: string;
  /** Hạn thanh toán của đơn trả trước (null với COD hoặc đơn đã thanh toán xong). */
  paymentDueAt: string | null;
  paidAt: string | null;
  /** Tiền hoàn cho người mua vì đơn đã trả trước bị hủy; `refundedAt` null: đang chờ sàn hoàn. */
  refund: { amount: number; refundedAt: string | null } | null;
  /** null: chưa bàn giao vận chuyển (hoặc đơn cũ không ghi vận đơn). */
  shipment: ShipmentDto | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDto[];
  events: OrderEventDto[];
  returns: ReturnDto[];
};

/**
 * Một lần bấm đặt hàng. Service đơn hàng nhận yêu cầu ngay (PROCESSING), kho xác nhận giữ hàng bất đồng bộ:
 * COMPLETED kèm các đơn (mỗi shop một đơn), hoặc REJECTED kèm lý do (hết hàng, giá đổi, voucher...).
 */
export type CheckoutStatus = 'PROCESSING' | 'COMPLETED' | 'REJECTED';

export type CheckoutDto = {
  id: string;
  status: CheckoutStatus;
  paymentMethod: PaymentMethod;
  error: { code: string; message: string; details?: unknown } | null;
  orders: OrderDto[];
  createdAt: string;
};

// ---------- Voucher ----------

export const voucherTypeSchema = z.enum(['FIXED', 'PERCENT', 'FREESHIP']);

export type VoucherDto = {
  code: string;
  title: string;
  /** null: voucher toàn sàn; có giá trị: chỉ áp cho sản phẩm của shop đó. */
  sellerId: string | null;
  shopName: string | null;
  discountType: z.infer<typeof voucherTypeSchema>;
  discountValue: number;
  minOrderValue: number;
  maxDiscountAmount: number | null;
  freeshipMaxAmount: number | null;
  usageLimit: number;
  usedCount: number;
  startsAt: string;
  endsAt: string;
  status: 'ACTIVE' | 'PAUSED' | 'EXPIRED';
};

// ---------- Tính giá (dùng chung: web xem trước, server tính chính thức) ----------

export const SHIPPING_FEE_PER_SHOP = 30_000;

export const DELIVERY_ESTIMATES: Record<ShippingMethod, string> = {
  EXPRESS_2H: 'NextPass Hỏa Tốc: Dự kiến giao trong 2 giờ',
  STANDARD: 'Giao tiêu chuẩn: Dự kiến giao trong 2-4 ngày',
};

export type PricedProduct = {
  price: number;
  isFlashSale?: boolean;
  flashSalePrice?: number | null;
  variants?: ProductVariants | null;
};

/** Giá thường của phân loại đã chọn (chưa tính flash sale); không có hoặc chưa chọn phân loại thì là giá sản phẩm. */
export function variantPrice(product: PricedProduct, variant?: string | null) {
  return product.variants?.options.find(option => option.label === variant)?.price ?? product.price;
}

/**
 * Giá bán thực tế của một sản phẩm (theo phân loại đã chọn): giá flash sale nếu đang chạy, ngược lại là giá thường.
 * Flash sale đăng ký theo % giảm trên giá sản phẩm, nên phân loại có giá khác được giảm cùng tỉ lệ.
 */
export function effectiveUnitPrice(product: PricedProduct, variant?: string | null) {
  const price = variantPrice(product, variant);
  if (!product.isFlashSale || !product.flashSalePrice) return price;
  if (price === product.price) return product.flashSalePrice;
  return Math.max(1, Math.round((price * product.flashSalePrice) / product.price));
}

/** Lý do phân loại đã chọn không đặt được, hoặc null nếu đặt được. */
export function variantProblem(product: Pick<PricedProduct, 'variants'>, variant?: string | null) {
  if (product.variants && !variant) return 'VARIANT_REQUIRED' as const;
  if (variant && !product.variants?.options.some(option => option.label === variant)) return 'VARIANT_UNAVAILABLE' as const;
  return null;
}

export type PricingLine = { sellerId: string; unitPrice: number; quantity: number };

export type ShopPricing = {
  sellerId: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  shippingDiscount: number;
  total: number;
};

export type CheckoutPricing = Omit<ShopPricing, 'sellerId'> & { shops: ShopPricing[] };

type VoucherRule = Pick<VoucherDto,
  'code' | 'sellerId' | 'shopName' | 'discountType' | 'discountValue' | 'minOrderValue'
  | 'maxDiscountAmount' | 'freeshipMaxAmount' | 'usageLimit' | 'usedCount' | 'startsAt' | 'endsAt' | 'status'>;

const vnd = (amount: number) => `${amount.toLocaleString('vi-VN')}₫`;

function groupByShop(lines: PricingLine[]) {
  const shops = new Map<string, number>();
  for (const line of lines) shops.set(line.sellerId, (shops.get(line.sellerId) ?? 0) + line.unitPrice * line.quantity);
  return shops;
}

/** Lý do voucher không dùng được cho giỏ hàng này, hoặc null nếu dùng được. */
export function voucherIneligibility(voucher: VoucherRule, lines: PricingLine[], now = new Date()): string | null {
  const time = now.getTime();
  if (voucher.status !== 'ACTIVE' || time < Date.parse(voucher.startsAt) || time > Date.parse(voucher.endsAt)) {
    return `Mã "${voucher.code}" không hợp lệ hoặc đã hết hạn.`;
  }
  if (voucher.usedCount >= voucher.usageLimit) return `Mã "${voucher.code}" đã hết lượt sử dụng.`;
  const shops = groupByShop(lines);
  let eligible = 0;
  if (voucher.sellerId) {
    if (!shops.has(voucher.sellerId)) {
      return `Mã "${voucher.code}" chỉ áp dụng cho sản phẩm của shop ${voucher.shopName ?? 'phát hành mã'}.`;
    }
    eligible = shops.get(voucher.sellerId)!;
  } else {
    for (const amount of shops.values()) eligible += amount;
  }
  if (eligible < voucher.minOrderValue) {
    return `Đơn hàng cần đạt tối thiểu ${vnd(voucher.minOrderValue)} để áp dụng mã này (hiện tại: ${vnd(eligible)}).`;
  }
  return null;
}

/** Chia `amount` theo tỉ lệ `weights`, phần dư làm tròn chia cho các phần lẻ lớn nhất; tổng luôn đúng bằng amount. */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map(weight => (amount * weight) / total);
  const result = exact.map(Math.floor);
  let rest = amount - result.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac);
  for (const { index } of order) {
    if (rest <= 0) break;
    result[index] += 1;
    rest -= 1;
  }
  return result;
}

/**
 * Tính tiền cho một lần đặt hàng: tách theo shop, mỗi shop một phí vận chuyển.
 * Voucher toàn sàn chia giảm giá cho các shop theo tỉ lệ tiền hàng; voucher của shop chỉ giảm cho shop đó.
 * Gọi voucherIneligibility trước; ở đây voucher được coi là hợp lệ.
 */
export function priceCheckout(lines: PricingLine[], voucher?: VoucherRule | null): CheckoutPricing {
  const shops = [...groupByShop(lines)].map(([sellerId, subtotal]) => ({
    sellerId, subtotal, shippingFee: SHIPPING_FEE_PER_SHOP, discount: 0, shippingDiscount: 0, total: 0,
  }));
  const scoped = voucher?.sellerId ? shops.filter(shop => shop.sellerId === voucher.sellerId) : shops;
  if (voucher && scoped.length > 0) {
    const eligible = scoped.reduce((sum, shop) => sum + shop.subtotal, 0);
    if (voucher.discountType === 'FREESHIP') {
      const shipping = scoped.reduce((sum, shop) => sum + shop.shippingFee, 0);
      const cap = voucher.freeshipMaxAmount || voucher.discountValue || shipping;
      allocate(Math.min(shipping, cap), scoped.map(shop => shop.shippingFee))
        .forEach((value, index) => { scoped[index].shippingDiscount = value; });
    } else {
      let discount = voucher.discountType === 'FIXED'
        ? voucher.discountValue
        : Math.round((eligible * voucher.discountValue) / 100);
      if (voucher.discountType === 'PERCENT' && voucher.maxDiscountAmount) discount = Math.min(discount, voucher.maxDiscountAmount);
      allocate(Math.min(discount, eligible), scoped.map(shop => shop.subtotal))
        .forEach((value, index) => { scoped[index].discount = value; });
    }
  }
  for (const shop of shops) shop.total = shop.subtotal - shop.discount + shop.shippingFee - shop.shippingDiscount;
  const sum = (key: keyof Omit<ShopPricing, 'sellerId'>) => shops.reduce((acc, shop) => acc + shop[key], 0);
  return {
    shops,
    subtotal: sum('subtotal'),
    shippingFee: sum('shippingFee'),
    discount: sum('discount'),
    shippingDiscount: sum('shippingDiscount'),
    total: sum('total'),
  };
}

/**
 * Tiền hoàn khi trả `goods` đồng tiền hàng (đơn giá × số lượng) của một đơn: mã giảm tiền hàng chia theo tỉ lệ tiền
 * từng món, nên trả hết thì hoàn đúng tiền hàng đã trả. Phí giao hàng không hoàn.
 */
export function returnRefund(order: { subtotal: number; discount: number }, goods: number): number {
  if (order.subtotal <= 0) return 0;
  return Math.max(0, goods - Math.round((order.discount * goods) / order.subtotal));
}
