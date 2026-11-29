'use client';

import { useSyncExternalStore } from 'react';
import type { BuyerOrder, Product } from '@/types';

// Dữ liệu vận hành đơn hàng & tồn kho dùng chung giữa trang Người mua và Người bán:
// - yêu cầu đổi trả (và hoàn kho khi shop duyệt)
// - nhật ký sự kiện của từng đơn (dòng thời gian)
// - ngưỡng cảnh báo tồn kho thấp theo từng sản phẩm
export const orderOpsKey = 'nextshop_order_ops';

export type OrderActor = 'BUYER' | 'SELLER' | 'SYSTEM';

export type OrderEventType =
  | 'CREATED'
  | 'STATUS_CHANGED'
  | 'RETURN_REQUESTED'
  | 'RETURN_APPROVED'
  | 'RETURN_REJECTED'
  | 'RESTOCKED';

export interface OrderEvent {
  id: string;
  orderId: string;
  type: OrderEventType;
  label: string;
  actor: OrderActor;
  note?: string;
  at: string; // ISO time
}

export type ReturnStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED';

export interface ReturnItem {
  productId: string;
  title: string;
  image?: string;
  quantity: number;
  unitPrice: number;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  items: ReturnItem[];
  reason: string;
  note?: string;
  refundAmount: number;
  status: ReturnStatus;
  requestedAt: string;
  resolvedAt?: string;
  sellerNote?: string;
}

export interface OrderOpsState {
  returns: ReturnRequest[];
  events: OrderEvent[];
  lowStockThresholds: Record<string, number>;
}

export const RETURN_REASONS = [
  'Sản phẩm lỗi / hư hỏng',
  'Giao sai sản phẩm / sai phân loại',
  'Thiếu hàng / thiếu phụ kiện',
  'Không đúng mô tả',
  'Đổi ý, không còn nhu cầu',
] as const;

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

const EMPTY: OrderOpsState = { returns: [], events: [], lowStockThresholds: {} };
const CHANGE_EVENT = 'nextshop-order-ops-change';

let cachedRaw: string | null | undefined;
let cachedState: OrderOpsState = EMPTY;

function normalize(value: unknown): OrderOpsState {
  const v = (value ?? {}) as Partial<OrderOpsState>;
  return {
    returns: Array.isArray(v.returns) ? v.returns : [],
    events: Array.isArray(v.events) ? v.events : [],
    lowStockThresholds: v.lowStockThresholds && typeof v.lowStockThresholds === 'object' ? v.lowStockThresholds : {},
  };
}

export function readOrderOps(): OrderOpsState {
  if (typeof window === 'undefined') return EMPTY;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(orderOpsKey);
  } catch {
    return cachedState;
  }
  if (raw === cachedRaw) return cachedState;
  cachedRaw = raw;
  try {
    cachedState = raw ? normalize(JSON.parse(raw)) : EMPTY;
  } catch {
    cachedState = EMPTY;
  }
  return cachedState;
}

function writeOrderOps(update: (state: OrderOpsState) => OrderOpsState): OrderOpsState {
  const next = update(readOrderOps());
  try {
    localStorage.setItem(orderOpsKey, JSON.stringify(next));
  } catch {
    // Bộ nhớ đầy hoặc bị chặn: vẫn giữ trạng thái trong phiên hiện tại
    cachedRaw = undefined;
    cachedState = next;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return next;
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === orderOpsKey) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** Hook đọc dữ liệu vận hành; tự cập nhật khi tab khác hoặc component khác ghi. */
export function useOrderOps(): OrderOpsState {
  return useSyncExternalStore(subscribe, readOrderOps, () => EMPTY);
}

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function makeEvent(orderId: string, type: OrderEventType, label: string, actor: OrderActor, note?: string): OrderEvent {
  return { id: newId('evt'), orderId, type, label, actor, note, at: new Date().toISOString() };
}

export function recordOrderEvent(orderId: string, type: OrderEventType, label: string, actor: OrderActor, note?: string) {
  writeOrderOps(state => ({ ...state, events: [...state.events, makeEvent(orderId, type, label, actor, note)] }));
}

// ---------- Đổi trả ----------

/** Một đơn chỉ được trả khi đã giao và không có yêu cầu nào đang chờ hoặc đã được duyệt. */
export function canRequestReturn(order: Pick<BuyerOrder, 'id' | 'status'>, state: OrderOpsState) {
  return order.status === 'DELIVERED'
    && !state.returns.some(r => r.orderId === order.id && r.status !== 'REJECTED');
}

export function latestReturnFor(orderId: string, state: OrderOpsState) {
  return [...state.returns].reverse().find(r => r.orderId === orderId);
}

export function requestReturn(input: {
  order: BuyerOrder;
  items: { productId: string; quantity: number }[];
  reason: string;
  note?: string;
}): ReturnRequest {
  const { order } = input;
  const items: ReturnItem[] = [];
  for (const pick of input.items) {
    const line = order.items.find(i => i.product.id === pick.productId);
    if (!line) throw new Error('Sản phẩm không thuộc đơn hàng này.');
    if (!Number.isInteger(pick.quantity) || pick.quantity < 0 || pick.quantity > line.quantity) {
      throw new Error(`Số lượng trả của "${line.product.title}" không hợp lệ.`);
    }
    if (pick.quantity > 0) {
      items.push({
        productId: line.product.id,
        title: line.product.title,
        image: line.product.image,
        quantity: pick.quantity,
        unitPrice: line.product.price,
      });
    }
  }
  if (items.length === 0) throw new Error('Hãy chọn ít nhất một sản phẩm cần trả.');
  if (!input.reason.trim()) throw new Error('Hãy chọn lý do trả hàng.');

  let created: ReturnRequest | undefined;
  writeOrderOps(state => {
    if (!canRequestReturn(order, state)) throw new Error('Đơn này chưa đủ điều kiện hoặc đã có yêu cầu trả hàng.');
    created = {
      id: newId('rt'),
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.shippingAddress.receiverName,
      items,
      reason: input.reason.trim(),
      note: input.note?.trim() || undefined,
      refundAmount: items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
      status: 'REQUESTED',
      requestedAt: new Date().toISOString(),
    };
    const summary = items.map(i => `${i.title} x${i.quantity}`).join(', ');
    return {
      ...state,
      returns: [...state.returns, created],
      events: [...state.events, makeEvent(order.id, 'RETURN_REQUESTED', 'Người mua gửi yêu cầu trả hàng', 'BUYER', `${created.reason} — ${summary}`)],
    };
  });
  return created!;
}

/**
 * Shop duyệt / từ chối yêu cầu trả hàng. Khi duyệt, `restock` được gọi cho từng dòng hàng
 * để cộng lại tồn kho; trạng thái chỉ đổi một lần nên bấm lặp không cộng kho hai lần.
 */
export function resolveReturn(
  returnId: string,
  approve: boolean,
  sellerNote: string | undefined,
  restock: (productId: string, quantity: number) => boolean,
) {
  const current = readOrderOps().returns.find(r => r.id === returnId);
  if (!current || current.status !== 'REQUESTED') return;

  const restocked = approve
    ? current.items.filter(item => restock(item.productId, item.quantity))
    : [];

  writeOrderOps(state => {
    const events = [...state.events];
    const note = sellerNote?.trim() || undefined;
    events.push(makeEvent(
      current.orderId,
      approve ? 'RETURN_APPROVED' : 'RETURN_REJECTED',
      approve ? 'Shop chấp nhận trả hàng, hoàn tiền cho người mua' : 'Shop từ chối yêu cầu trả hàng',
      'SELLER',
      note,
    ));
    if (restocked.length > 0) {
      events.push(makeEvent(
        current.orderId,
        'RESTOCKED',
        'Hàng trả được nhập lại kho',
        'SYSTEM',
        restocked.map(i => `${i.title} +${i.quantity}`).join(', '),
      ));
    }
    return {
      ...state,
      events,
      returns: state.returns.map(r => r.id === returnId
        ? { ...r, status: approve ? 'APPROVED' : 'REJECTED', resolvedAt: new Date().toISOString(), sellerNote: note }
        : r),
    };
  });
}

// ---------- Tồn kho thấp ----------

export function setLowStockThreshold(productId: string, threshold: number) {
  if (!Number.isInteger(threshold) || threshold < 0) return;
  writeOrderOps(state => ({ ...state, lowStockThresholds: { ...state.lowStockThresholds, [productId]: threshold } }));
}

export interface LowStockItem {
  product: Product;
  stock: number;
  threshold: number;
  suggestedQuantity: number;
  level: 'OUT' | 'LOW';
}

/** Sản phẩm có tồn kho ≤ ngưỡng; gợi ý nhập đủ lên gấp 3 lần ngưỡng (tối thiểu 10). */
export function lowStockItems(products: Product[], state: OrderOpsState): LowStockItem[] {
  return products
    .map(product => {
      const stock = product.stockQuantity ?? (product.inStock ? Number.POSITIVE_INFINITY : 0);
      const threshold = state.lowStockThresholds[product.id] ?? DEFAULT_LOW_STOCK_THRESHOLD;
      const target = Math.max(threshold * 3, 10);
      return {
        product,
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
  at?: string;      // ISO khi có, hoặc chuỗi hiển thị sẵn của dữ liệu cũ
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
 * Dòng thời gian của đơn: các mốc trạng thái (mốc đã qua lấy giờ từ nhật ký nếu có),
 * sau đó là các sự kiện phát sinh như đổi trả, hoàn kho.
 */
export function buildTimeline(order: Pick<BuyerOrder, 'id' | 'status' | 'createdAt'>, state: OrderOpsState): TimelineStep[] {
  const events = state.events.filter(e => e.orderId === order.id);
  const reached = STATUS_FLOW.findIndex(s => s.status === order.status);
  const steps: TimelineStep[] = STATUS_FLOW.map((s, index) => {
    const logged = index === 0
      ? events.find(e => e.type === 'CREATED')
      : [...events].reverse().find(e => e.type === 'STATUS_CHANGED' && e.note === s.status);
    return {
      key: s.status,
      label: s.label,
      actor: index === 0 ? 'BUYER' : index === 3 ? 'SYSTEM' : 'SELLER',
      at: logged?.at ?? (index === 0 ? order.createdAt : undefined),
      done: index <= reached,
      tone: index <= reached && index === 3 ? 'success' : 'default',
    };
  });
  for (const e of events) {
    if (e.type === 'CREATED' || e.type === 'STATUS_CHANGED') continue;
    steps.push({
      key: e.id,
      label: e.label,
      actor: e.actor,
      note: e.note,
      at: e.at,
      done: true,
      tone: e.type === 'RETURN_REJECTED' ? 'danger' : e.type === 'RETURN_REQUESTED' ? 'warning' : 'success',
    });
  }
  return steps;
}

export function formatEventTime(at?: string) {
  if (!at) return '';
  // Chỉ phân tích chuỗi ISO; dữ liệu cũ ("12/11/2026 09:30", "Vừa xong") đã là chuỗi hiển thị dd/mm
  // và new Date() sẽ hiểu nhầm thành mm/dd.
  if (!/^\d{4}-\d{2}-\d{2}T/.test(at)) return at;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}
