import { z } from 'zod';

/**
 * Envelope chung cho mọi domain event đi qua RabbitMQ.
 * `id` dùng để consumer khử trùng lặp, `correlationId` để nối log xuyên service,
 * `traceparent` (W3C, có khi bật tracing) để span xử lý sự kiện nối vào trace của thao tác gốc.
 */
export const eventEnvelopeSchema = <T extends z.ZodType>(type: string, payload: T) =>
  z.object({
    id: z.uuid(),
    type: z.literal(type),
    version: z.number().int().positive(),
    occurredAt: z.iso.datetime({ offset: true }),
    producer: z.string().min(1),
    correlationId: z.string().min(1).optional(),
    traceparent: z.string().min(1).max(100).optional(),
    payload,
  });

export type EventEnvelope<TType extends string, TPayload> = {
  id: string;
  type: TType;
  version: number;
  occurredAt: string;
  producer: string;
  correlationId?: string;
  traceparent?: string;
  payload: TPayload;
};

// ---------- Sự kiện giữa các service (routing key = type) ----------

/** Shop được duyệt (core/shops): identity nâng tài khoản người nộp lên SELLER. */
export const SHOP_APPROVED = 'shop.approved';
export const shopApprovedPayloadSchema = z.object({
  applicationId: z.string().min(1),
  sellerId: z.string().min(1),
  shopName: z.string().min(1),
});
export type ShopApprovedPayload = z.infer<typeof shopApprovedPayloadSchema>;

// ---------- Đánh giá → thông báo ----------

const reviewRef = z.object({
  reviewId: z.string().min(1),
  productTitle: z.string(),
  productSlug: z.string().nullable(),
});

/** Đánh giá vừa được đăng: báo cho shop. */
export const REVIEW_CREATED = 'review.created';
export const reviewCreatedPayloadSchema = reviewRef.extend({
  sellerId: z.string().min(1),
  userName: z.string(),
  rating: z.number().int().min(1).max(5),
  comment: z.string(),
});
export type ReviewCreatedPayload = z.infer<typeof reviewCreatedPayloadSchema>;

/** Shop trả lời đánh giá lần đầu (sửa câu trả lời thì không phát lại): báo cho người viết đánh giá. */
export const REVIEW_REPLIED = 'review.replied';
export const reviewRepliedPayloadSchema = reviewRef.extend({
  buyerId: z.string().min(1),
  shopName: z.string(),
  reply: z.string(),
});
export type ReviewRepliedPayload = z.infer<typeof reviewRepliedPayloadSchema>;

// ---------- Danh mục → tìm kiếm ----------

/**
 * Dữ liệu tìm kiếm của sản phẩm vừa đổi (tạo, sửa, xóa, flash sale, tài trợ). Chỉ mang id: bên nhận lấy bản mới nhất
 * từ core, nên sự kiện đến lệch thứ tự hay lặp lại cũng không làm index cũ đi.
 */
export const PRODUCT_CHANGED = 'product.changed';
export const productChangedPayloadSchema = z.object({ productIds: z.array(z.string().min(1)).min(1).max(1000) });
export type ProductChangedPayload = z.infer<typeof productChangedPayloadSchema>;

/**
 * Một phiên bản sản phẩm người bán vừa đăng (đã qua bộ lọc từ khóa) cần kiểm duyệt AI (chữ và ảnh).
 * Core tự xử lý ở hàng đợi riêng để lời gọi AI chậm không chặn saga đặt hàng.
 */
export const PRODUCT_REVIEW_REQUESTED = 'product.review_requested';
export const productReviewRequestedPayloadSchema = z.object({
  productId: z.string().min(1),
  version: z.number().int().positive(),
});
export type ProductReviewRequestedPayload = z.infer<typeof productReviewRequestedPayloadSchema>;

// ---------- Flash sale (core/promotions → cổng suất của ordering) ----------
// Core là nguồn sự thật (trừ suất khi giữ hàng, dưới khóa dòng). Ordering giữ bộ đếm suất trong Redis để từ chối
// ngay các lần đặt hàng vượt suất lúc cao điểm, thay vì đẩy hết vào saga rồi mới bị kho từ chối.

/** Flash sale bắt đầu (hoặc thay flash sale cũ) với `quota` suất; null: không giới hạn suất. */
export const FLASH_SALE_STARTED = 'flash_sale.started';
export const flashSaleStartedPayloadSchema = z.object({
  productId: z.string().min(1),
  quota: z.number().int().nonnegative().nullable(),
  startedAt: z.iso.datetime({ offset: true }),
});
export type FlashSaleStartedPayload = z.infer<typeof flashSaleStartedPayloadSchema>;

/** Flash sale kết thúc (hết suất hoặc quản trị viên dừng): sản phẩm về giá thường. */
export const FLASH_SALE_ENDED = 'flash_sale.ended';
export const flashSaleEndedPayloadSchema = z.object({
  productId: z.string().min(1),
  endedAt: z.iso.datetime({ offset: true }),
});
export type FlashSaleEndedPayload = z.infer<typeof flashSaleEndedPayloadSchema>;

// ---------- Saga đặt hàng (service ordering ↔ kho trong core) ----------
// checkout.requested → stock.reserved | stock.rejected → (thanh toán) → order.cancelled | order.shipped → ...

const quantityLine = z.object({ productId: z.string().min(1), quantity: z.number().int().positive() });

/** Người mua bấm đặt hàng (ordering): kho kiểm tra, tính giá, giữ hàng và trừ voucher, flash sale. */
export const CHECKOUT_REQUESTED = 'checkout.requested';
export const checkoutRequestedPayloadSchema = z.object({
  checkoutId: z.uuid(),
  buyerId: z.string().min(1),
  items: z.array(quantityLine.extend({ variant: z.string().optional() })).min(1),
  voucherCode: z.string().optional(),
  expectedTotal: z.number().int().optional(),
  requestedAt: z.iso.datetime({ offset: true }),
});
export type CheckoutRequestedPayload = z.infer<typeof checkoutRequestedPayloadSchema>;

/** Kho đã giữ hàng (core): giá chốt theo từng shop, ordering tạo đơn từ đây. */
export const STOCK_RESERVED = 'stock.reserved';
export const stockReservedPayloadSchema = z.object({
  checkoutId: z.uuid(),
  commissionRate: z.number().min(0),
  shops: z.array(z.object({
    sellerId: z.string().min(1),
    shopName: z.string().min(1),
    subtotal: z.number().int(),
    shippingFee: z.number().int(),
    discount: z.number().int(),
    shippingDiscount: z.number().int(),
    total: z.number().int(),
    voucherCode: z.string().nullable(),
    lines: z.array(z.object({
      productId: z.string().min(1),
      title: z.string(),
      image: z.string().nullable(),
      variant: z.string().nullable(),
      unitPrice: z.number().int(),
      quantity: z.number().int().positive(),
      product: z.record(z.string(), z.unknown()),
    })).min(1),
  })).min(1),
});
export type StockReservedPayload = z.infer<typeof stockReservedPayloadSchema>;

/** Kho từ chối (core): không giữ gì, không trừ voucher. message hiển thị được cho người mua. */
export const STOCK_REJECTED = 'stock.rejected';
export const stockRejectedPayloadSchema = z.object({
  checkoutId: z.uuid(),
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});
export type StockRejectedPayload = z.infer<typeof stockRejectedPayloadSchema>;

const orderRef = z.object({ orderId: z.string().min(1), checkoutId: z.uuid(), sellerId: z.string().min(1) });

/** Đơn bị hủy: kho trả lại phần đã giữ; DELIVERY_FAILED (giao không được, hàng về shop) thì nhập lại hàng đã xuất. */
export const ORDER_CANCELLED = 'order.cancelled';
export const orderCancelledPayloadSchema = orderRef.extend({ reason: z.enum(['BUYER', 'SELLER', 'PAYMENT_EXPIRED', 'DELIVERY_FAILED']) });
export type OrderCancelledPayload = z.infer<typeof orderCancelledPayloadSchema>;

/**
 * Mỗi mốc trong nhật ký đơn (tạo đơn, thanh toán, đổi trạng thái, hủy, trả hàng...): service notification báo cho
 * người mua và shop. `type` là loại mốc trong nhật ký đơn, `status` là trạng thái đơn sau mốc đó.
 */
export const ORDER_STATUS_CHANGED = 'order.status_changed';
/** Nội dung đơn để viết email (hàng, tiền, nơi nhận). */
export const orderSummarySchema = z.object({
  items: z.array(z.object({
    title: z.string(),
    variant: z.string().nullable(),
    quantity: z.number().int().positive(),
    unitPrice: z.number().int().nonnegative(),
  })),
  subtotal: z.number().int().nonnegative(),
  shippingFee: z.number().int().nonnegative(),
  /** Tổng giảm giá: tiền hàng và phí giao. */
  discount: z.number().int().nonnegative(),
  paymentMethod: z.enum(['COD', 'VIETQR', 'CARD']),
  /** Tên, số điện thoại và địa chỉ nhận hàng (chỉ đưa vào email của người mua). */
  shipTo: z.string(),
  /** Hạn thanh toán của đơn đang chờ thanh toán. */
  paymentDueAt: z.iso.datetime({ offset: true }).nullable(),
  /** Vận đơn của đơn đã bàn giao vận chuyển (sự kiện cũ không có). */
  shipment: z.object({
    carrier: z.string(),
    trackingCode: z.string().nullable(),
    trackUrl: z.string().nullable(),
    stage: z.string(),
  }).nullish(),
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;
export const orderStatusChangedPayloadSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  buyerId: z.string().min(1),
  sellerId: z.string().min(1),
  shopName: z.string(),
  type: z.string().min(1),
  label: z.string(),
  status: z.string().min(1),
  actor: z.string().min(1),
  total: z.number().int().nonnegative(),
  note: z.string().nullable(),
  /** Sự kiện cũ không có. */
  order: orderSummarySchema.optional(),
});
export type OrderStatusChangedPayload = z.infer<typeof orderStatusChangedPayloadSchema>;

/** Đơn đã bàn giao vận chuyển: hàng rời kho. */
export const ORDER_SHIPPED = 'order.shipped';
export const orderShippedPayloadSchema = orderRef;
export type OrderShippedPayload = z.infer<typeof orderShippedPayloadSchema>;

/**
 * Đơn giao thành công: core ghi nhận người mua đã mua sản phẩm (điều kiện viết đánh giá); payment ghi doanh thu của
 * shop trừ phí sàn (`settlement`, có từ khi có quyết toán; sự kiện cũ không có thì bỏ qua).
 */
export const ORDER_DELIVERED = 'order.delivered';
export const orderSettlementSchema = z.object({
  sellerId: z.string().min(1),
  shopName: z.string(),
  orderNumber: z.string().min(1),
  /** Người mua trả cho đơn (gồm phí vận chuyển, đã trừ giảm giá). */
  total: z.number().int().nonnegative(),
  /** Tiền hàng: phí sàn tính trên số này. */
  subtotal: z.number().int().nonnegative(),
  commissionRate: z.number().nonnegative(),
  paymentMethod: z.enum(['COD', 'VIETQR', 'CARD']),
  deliveredAt: z.iso.datetime({ offset: true }),
});
export type OrderSettlement = z.infer<typeof orderSettlementSchema>;
export const orderDeliveredPayloadSchema = z.object({
  orderId: z.string().min(1),
  buyerId: z.string().min(1),
  productIds: z.array(z.string().min(1)).min(1),
  settlement: orderSettlementSchema.optional(),
});
export type OrderDeliveredPayload = z.infer<typeof orderDeliveredPayloadSchema>;

/** `variant`: phân loại được nhập lại kho (không có: sản phẩm không có phân loại, hoặc sự kiện cũ). */
const restockLine = quantityLine.extend({ title: z.string(), variant: z.string().optional() });

/** Shop chấp nhận trả hàng: kho nhập lại hàng trả. */
export const ORDER_RETURN_APPROVED = 'order.return_approved';
export const orderReturnApprovedPayloadSchema = z.object({
  orderId: z.string().min(1),
  returnId: z.string().min(1),
  items: z.array(restockLine).min(1),
  /**
   * `amount`: tiền hoàn cho người mua (đã trừ phần mã giảm giá), payment trừ vào doanh thu của shop. `goodsAmount`: tiền
   * hàng trả trước giảm giá, để trả lại phí sàn (phí tính trên tiền hàng); sự kiện cũ không có thì dùng `amount`.
   */
  refund: z.object({
    sellerId: z.string().min(1),
    amount: z.number().int().nonnegative(),
    goodsAmount: z.number().int().nonnegative().optional(),
    commissionRate: z.number().nonnegative(),
  }).optional(),
});
export type OrderReturnApprovedPayload = z.infer<typeof orderReturnApprovedPayloadSchema>;

/** Kho đã nhập lại hàng trả (chỉ các sản phẩm còn trong danh mục): ordering ghi vào nhật ký đơn. */
export const STOCK_RESTOCKED = 'stock.restocked';
export const stockRestockedPayloadSchema = z.object({
  orderId: z.string().min(1),
  returnId: z.string().min(1),
  items: z.array(restockLine),
});
export type StockRestockedPayload = z.infer<typeof stockRestockedPayloadSchema>;
