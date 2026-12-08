// Giỏ hàng lưu trong localStorage của trình duyệt: chỉ giữ id sản phẩm, số lượng và phân loại.
// Giá, tên, tồn kho luôn lấy từ danh mục mới nhất khi hiển thị, nên không bao giờ dùng giá cũ đã lưu.
import type { CartItem, Product } from '@/types';

export const CART_STORAGE_KEY = 'nextshop:cart:v1';
export const MAX_LINE_QUANTITY = 999;
const MAX_LINES = 100;

export type StoredCartLine = { productId: string; quantity: number; selectedVariant?: string };

const clampQuantity = (quantity: number) =>
  Number.isFinite(quantity) ? Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.floor(quantity))) : 1;

/** Đọc chuỗi JSON đã lưu; dữ liệu hỏng hoặc sai dạng thì bỏ qua từng dòng, không bao giờ ném lỗi. */
export function parseCart(raw: string | null): StoredCartLine[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const lines: StoredCartLine[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const { productId, quantity, selectedVariant } = entry as Record<string, unknown>;
    if (typeof productId !== 'string' || !productId || lines.some(line => line.productId === productId)) continue;
    if (typeof quantity !== 'number') continue;
    lines.push({
      productId,
      quantity: clampQuantity(quantity),
      ...(typeof selectedVariant === 'string' && selectedVariant ? { selectedVariant } : {}),
    });
    if (lines.length >= MAX_LINES) break;
  }
  return lines;
}

export function addLine(lines: StoredCartLine[], productId: string, quantity = 1, selectedVariant?: string): StoredCartLine[] {
  const existing = lines.find(line => line.productId === productId);
  if (existing) {
    return lines.map(line => line === existing ? { ...line, quantity: clampQuantity(line.quantity + quantity) } : line);
  }
  if (lines.length >= MAX_LINES) return lines;
  return [...lines, { productId, quantity: clampQuantity(quantity), ...(selectedVariant ? { selectedVariant } : {}) }];
}

/** Số lượng < 1 nghĩa là bỏ khỏi giỏ. */
export function setLineQuantity(lines: StoredCartLine[], productId: string, quantity: number): StoredCartLine[] {
  if (!(quantity >= 1)) return removeLine(lines, productId);
  return lines.map(line => line.productId === productId ? { ...line, quantity: clampQuantity(quantity) } : line);
}

export const removeLine = (lines: StoredCartLine[], productId: string) => lines.filter(line => line.productId !== productId);

/** Ghép với danh mục: sản phẩm không còn trong danh mục thì ẩn khỏi giỏ. */
export function resolveCart(lines: StoredCartLine[], products: Product[]): CartItem[] {
  const byId = new Map(products.map(product => [product.id, product]));
  return lines.flatMap(line => {
    const product = byId.get(line.productId);
    return product ? [{ product, quantity: line.quantity, selectedVariant: line.selectedVariant }] : [];
  });
}

// ---- Kho dùng chung cho useSyncExternalStore (đồng bộ cả giữa các tab) ----
const EMPTY: StoredCartLine[] = [];
let cachedRaw: string | null = null;
let cachedLines: StoredCartLine[] = EMPTY;
let memoryOnly = false;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getCartSnapshot(): StoredCartLine[] {
  if (memoryOnly) return cachedLines;
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedLines = parseCart(raw);
  }
  return cachedLines;
}

export const getServerCartSnapshot = () => EMPTY;

export function subscribeCart(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === CART_STORAGE_KEY || event.key === null) listener(); };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function writeCart(update: (lines: StoredCartLine[]) => StoredCartLine[]) {
  const next = update(getCartSnapshot());
  try {
    if (next.length) window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(CART_STORAGE_KEY);
  } catch {
    // Trình duyệt chặn localStorage (chế độ riêng tư...): vẫn giữ trong bộ nhớ cho phiên hiện tại.
    memoryOnly = true;
    cachedLines = next;
  }
  listeners.forEach(listener => listener());
}
