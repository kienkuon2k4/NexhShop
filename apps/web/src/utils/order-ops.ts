import type { OrderActor, OrderEventDto, ReturnDto } from '@nextshop/contracts';
import { DEFAULT_LOW_STOCK_THRESHOLD, SHIPMENT_STAGE_LABELS } from '@nextshop/contracts';
import type { BuyerOrder, Product } from '@/types';

// Hàm hiển thị cho vận hành đơn hàng & tồn kho. Dữ liệu (nhật ký, yêu cầu trả hàng, ngưỡng tồn kho)
// do core API lưu và trả về kèm đơn / sản phẩm; các thao tác ghi đi qua API.

export type { OrderActor, ReturnStatus } from '@nextshop/contracts';
export type OrderEvent = OrderEventDto;
export type ReturnRequest = ReturnDto;
export { DEFAULT_LOW_STOCK_THRESHOLD };

export const RETURN_REASONS = [
  'Sản phẩm lỗi / hư hỏng',
  'Giao sai sản phẩm / sai phân loại',
  'Thiếu hàng / thiếu phụ kiện',
  'Không đúng mô tả',
  'Đổi ý, không còn nhu cầu',
] as const;

// ---------- Đổi trả ----------

/** Một đơn chỉ được trả khi đã giao và không có yêu cầu nào đang chờ hoặc đã được duyệt. */
export function canRequestReturn(order: Pick<BuyerOrder, 'status' | 'returns'>) {
  return order.status === 'DELIVERED' && !(order.returns ?? []).some(r => r.status !== 'REJECTED');
}

export function latestReturnFor(order: Pick<BuyerOrder, 'returns'>): ReturnRequest | undefined {
  return order.returns?.at(-1);
}

// ---------- Tồn kho thấp ----------

/** Tiền sàn phải hoàn cho người mua: đơn đã thanh toán bị hủy, hoặc trả hàng được duyệt. `refundedAt` null: đang chờ. */
export function refundOf(order: Pick<BuyerOrder, 'refund' | 'returns'>): { amount: number; refundedAt: string | null } | undefined {
  if (order.refund) return order.refund;
  const approved = order.returns?.find(item => item.status === 'APPROVED' && item.refundAmount > 0);
  return approved && { amount: approved.refundAmount, refundedAt: approved.refundedAt };
}

export interface LowStockItem {
  product: Product;
  /** Phân loại sắp hết (không có: sản phẩm không có phân loại). */
  variant?: string;
  stock: number;
  threshold: number;
  suggestedQuantity: number;
  level: 'OUT' | 'LOW';
}

/** Sản phẩm (hoặc từng phân loại) có tồn kho ≤ ngưỡng; gợi ý nhập đủ lên gấp 3 lần ngưỡng (tối thiểu 10). */
export function lowStockItems(products: Product[]): LowStockItem[] {
  return products
    .flatMap((product): Pick<LowStockItem, 'product' | 'variant' | 'stock'>[] => {
      const whole = product.stockQuantity ?? (product.inStock ? Number.POSITIVE_INFINITY : 0);
      return product.variants
        ? product.variants.options.map(option => ({ product, variant: option.label, stock: option.stockQuantity ?? whole }))
        : [{ product, stock: whole }];
    })
    .map(({ product, variant, stock }) => {
      const threshold = product.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD;
      const target = Math.max(threshold * 3, 10);
      return {
        product,
        ...(variant ? { variant } : {}),
        stock,
        threshold,
        suggestedQuantity: Number.isFinite(stock) ? Math.max(target - stock, 1) : 0,
        level: stock <= 0 ? 'OUT' as const : 'LOW' as const,
      };
    })
    .filter(item => Number.isFinite(item.stock) && item.stock <= item.threshold)
    .sort((a, b) => a.stock - b.stock);
}

// ---------- Dòng thời gian ----------

export interface TimelineStep {
  key: string;
  label: string;
  actor: OrderActor;
  note?: string;
  at?: string;      // ISO khi có, hoặc chuỗi hiển thị sẵn
  done: boolean;
  tone: 'default' | 'success' | 'warning' | 'danger';
}

const STATUS_FLOW: Array<{ status: BuyerOrder['status']; label: string }> = [
  { status: 'PENDING', label: 'Đặt hàng thành công' },
  { status: 'PACKING', label: 'Shop đang đóng gói' },
  { status: 'SHIPPED', label: 'Đã bàn giao đơn vị vận chuyển' },
  { status: 'DELIVERED', label: 'Giao hàng thành công' },
];

/**
 * Dòng thời gian của đơn: các mốc trạng thái (giờ lấy từ nhật ký), hành trình giao hàng nằm ngay sau mốc bàn giao,
 * sau cùng là các sự kiện phát sinh như hủy đơn, đổi trả, hoàn kho.
 */
export function buildTimeline(
  order: Pick<BuyerOrder, 'status' | 'createdAt' | 'placedAt' | 'events'>,
): TimelineStep[] {
  const events = order.events ?? [];
  const cancelled = order.status === 'CANCELLED';
  const reached = STATUS_FLOW.findIndex(s => s.status === order.status);
  const steps: TimelineStep[] = STATUS_FLOW.map((s, index) => {
    const logged = [...events].reverse().find(e => (e.type === 'CREATED' || e.type === 'STATUS_CHANGED') && e.status === s.status);
    const done = cancelled ? !!logged || index === 0 : index <= reached;
    return {
      key: s.status,
      label: s.label,
      actor: logged?.actor ?? (index === 0 ? 'BUYER' : index === 3 ? 'SYSTEM' : 'SELLER'),
      note: (logged?.type === 'STATUS_CHANGED' && logged.note) || undefined,
      at: logged?.at ?? (index === 0 ? order.placedAt ?? order.createdAt : undefined),
      done,
      tone: done && index === 3 ? 'success' : 'default',
    };
  });
  steps.splice(STATUS_FLOW.findIndex(s => s.status === 'SHIPPED') + 1, 0, ...events.filter(e => e.type === 'SHIPMENT_UPDATED').map((e): TimelineStep => ({
    key: e.id, label: e.label, actor: e.actor, note: e.note ?? undefined, at: e.at, done: true,
    tone: e.label === SHIPMENT_STAGE_LABELS.DELIVERY_FAILED ? 'danger' : 'default',
  })));
  for (const e of events) {
    if (e.type === 'CREATED' || e.type === 'SHIPMENT_UPDATED' || (e.type === 'STATUS_CHANGED' && e.status !== 'CANCELLED')) continue;
    steps.push({
      key: e.id,
      label: e.label,
      actor: e.actor,
      note: e.note ?? undefined,
      at: e.at,
      done: true,
      tone: e.type === 'RETURN_REJECTED' || e.status === 'CANCELLED'
        ? 'danger'
        : e.type === 'RETURN_REQUESTED' || e.type === 'REFUND_REQUIRED' ? 'warning' : 'success',
    });
  }
  return steps;
}

export function formatEventTime(at?: string) {
  if (!at) return '';
  // Chỉ phân tích chuỗi ISO; chuỗi hiển thị sẵn ("12/11/2026 09:30") là dd/mm và new Date() sẽ hiểu nhầm thành mm/dd.
  if (!/^\d{4}-\d{2}-\d{2}T/.test(at)) return at;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}
