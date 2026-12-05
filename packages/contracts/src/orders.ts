import { z } from 'zod';
import { eventEnvelopeSchema } from './events.ts';

/** Hàng đợi chứa mã yêu cầu đặt hàng, do order-worker tiêu thụ. */
export const ORDER_REQUESTS_QUEUE = 'nextshop.order-requests';

/** Trạng thái của một yêu cầu đặt hàng, khớp với CHECK trong bảng order_requests. */
export const orderStatusSchema = z.enum([
  'QUEUED', 'OUT_OF_STOCK', 'PENDING', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const orderLineSchema = z.object({
  sku: z.string().min(1),
  quantity: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

/** Lệnh đặt hàng mà web gửi sang order service (một đơn cho một shop). */
export const placeOrderCommandSchema = z.object({
  id: z.string().min(1),
  buyerId: z.string().min(1),
  shopId: z.string().min(1),
  items: z.array(orderLineSchema).min(1),
});
export type PlaceOrderCommand = z.infer<typeof placeOrderCommandSchema>;

export const orderStatusChangedEventSchema = eventEnvelopeSchema(
  'order.status-changed',
  z.object({
    orderId: z.string().min(1),
    shopId: z.string().min(1),
    status: orderStatusSchema,
    actorId: z.string().min(1),
  }),
);
export type OrderStatusChangedEvent = z.infer<typeof orderStatusChangedEventSchema>;
