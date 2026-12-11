import type { ShopDto } from '@nextshop/contracts';
import type { BuyerOrder } from '@/types';
import { isSale } from './seller-stats.ts';

export type ShopFinance = {
  sellerId: string;
  shopName: string;
  orders: number;
  items: number;
  /** Tiền hàng của các đơn không bị hủy và đã đặt xong. */
  gmv: number;
  /** Phí sàn chốt lúc đặt. */
  commission: number;
  /** Tiền hoàn cho các yêu cầu trả hàng đã duyệt. */
  refunded: number;
};

type OrderFacts = Pick<BuyerOrder, 'status' | 'sellerId' | 'shopName' | 'totalPrice' | 'commissionFee' | 'items' | 'returns'>;

const emptyRow = (sellerId: string, shopName: string): ShopFinance => ({ sellerId, shopName, orders: 0, items: 0, gmv: 0, commission: 0, refunded: 0 });

/** Doanh số và phí sàn của từng gian hàng (doanh số cao trước), kể cả gian hàng chưa có đơn. */
export function shopFinances(shops: Pick<ShopDto, 'sellerId' | 'shopName'>[], orders: OrderFacts[]): ShopFinance[] {
  const rows = new Map(shops.map(shop => [shop.sellerId, emptyRow(shop.sellerId, shop.shopName)]));
  for (const order of orders) {
    if (!isSale(order) || !order.sellerId) continue;
    const row = rows.get(order.sellerId) ?? emptyRow(order.sellerId, order.shopName ?? order.sellerId);
    rows.set(order.sellerId, row);
    row.orders += 1;
    row.items += order.items.reduce((sum, item) => sum + item.quantity, 0);
    row.gmv += order.totalPrice;
    row.commission += order.commissionFee ?? 0;
    row.refunded += (order.returns ?? []).reduce((sum, item) => sum + (item.status === 'APPROVED' ? item.refundAmount : 0), 0);
  }
  return [...rows.values()].sort((a, b) => b.gmv - a.gmv);
}

export function sumFinances(rows: ShopFinance[]) {
  const total = emptyRow('', 'Toàn sàn');
  for (const row of rows) {
    for (const key of ['orders', 'items', 'gmv', 'commission', 'refunded'] as const) total[key] += row[key];
  }
  return total;
}

/** Ô chữ của CSV. Chữ bắt đầu bằng = + - @ thì thêm dấu nháy để Excel không chạy như công thức. */
const csvText = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

/** Bảng doanh số dạng CSV (có BOM để Excel đọc đúng tiếng Việt). */
export function financeCsv(rows: ShopFinance[]) {
  const lines = [...rows, sumFinances(rows)].map(row =>
    [csvText(row.shopName), row.orders, row.items, row.gmv, row.commission, row.refunded].join(','));
  return `﻿${['Gian hàng,Số đơn,Sản phẩm bán,Doanh số (VNĐ),Phí sàn (VNĐ),Hoàn tiền (VNĐ)', ...lines].join('\r\n')}`;
}
