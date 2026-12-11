import type { BuyerOrder, Product } from '@/types';

const DAY_MS = 86_400_000;
/** Việt Nam luôn là UTC+7. */
const VN_OFFSET_MS = 7 * 3_600_000;

/** Ngày yyyy-mm-dd theo giờ Việt Nam. */
export const dayOf = (time: number) => new Date(time + VN_OFFSET_MS).toISOString().slice(0, 10);

type OrderFacts = Pick<BuyerOrder, 'status' | 'totalPrice' | 'placedAt'>;

/** Đơn được tính vào doanh số: không tính đơn đã hủy và đơn chưa thanh toán. */
export const isSale = (order: Pick<OrderFacts, 'status'>) => order.status !== 'CANCELLED' && order.status !== 'AWAITING_PAYMENT';

const revenueOf = (orders: OrderFacts[]) => orders.reduce((sum, order) => sum + order.totalPrice, 0);

/** Tình hình đơn hàng của gian hàng tại thời điểm `now`. */
export function shopStats(orders: OrderFacts[], now: number) {
  const month = dayOf(now).slice(0, 7);
  const monthSales = orders.filter(order => isSale(order) && order.placedAt && dayOf(Date.parse(order.placedAt)).startsWith(month));
  const count = (status: BuyerOrder['status']) => orders.filter(order => order.status === status).length;
  return {
    monthRevenue: revenueOf(monthSales),
    monthOrders: monthSales.length,
    toConfirm: count('PENDING'),
    packing: count('PACKING'),
    cancelled: count('CANCELLED'),
    total: orders.length,
  };
}

export type DailySales = { day: string; revenue: number; orders: number };

/** Doanh số từng ngày của `days` ngày gần nhất tính cả hôm nay (ngày cũ trước). */
export function dailySales(orders: OrderFacts[], days: number, now: number): DailySales[] {
  const result = new Map<string, DailySales>();
  for (let ago = days - 1; ago >= 0; ago -= 1) {
    const day = dayOf(now - ago * DAY_MS);
    result.set(day, { day, revenue: 0, orders: 0 });
  }
  for (const order of orders) {
    const entry = isSale(order) && order.placedAt ? result.get(dayOf(Date.parse(order.placedAt))) : undefined;
    if (!entry) continue;
    entry.revenue += order.totalPrice;
    entry.orders += 1;
  }
  return [...result.values()];
}

/** Điểm đánh giá của gian hàng: trung bình mọi đánh giá của các sản phẩm đang bán. */
export function shopRating(products: Pick<Product, 'rating' | 'reviewsCount'>[]) {
  const count = products.reduce((sum, product) => sum + product.reviewsCount, 0);
  const total = products.reduce((sum, product) => sum + product.rating * product.reviewsCount, 0);
  return { count, average: count ? Math.round((total / count) * 10) / 10 : 0 };
}
