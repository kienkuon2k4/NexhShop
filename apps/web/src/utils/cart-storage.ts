// Giỏ hàng lưu trong localStorage của trình duyệt: chỉ giữ id sản phẩm, phân loại và số lượng.
// Giá, tên, tồn kho luôn lấy từ danh mục mới nhất khi hiển thị, nên không bao giờ dùng giá cũ đã lưu.
// Mỗi phân loại của một sản phẩm là một dòng riêng. Đã đăng nhập thì giỏ đồng bộ với tài khoản (xem cart-sync.ts).
import {
  MAX_CART_LINES, MAX_LINE_QUANTITY, applyCartChanges, cartLineSchema, sameCartLine, type CartLine,
} from '@nextshop/contracts';
import type { CartItem, Product } from '@/types';

export { MAX_CART_LINES, MAX_LINE_QUANTITY };
export type { CartLine };

/** Một dòng trong giỏ: sản phẩm và phân loại. */
export type LineRef = Pick<CartLine, 'productId' | 'variant'>;

export const CART_STORAGE_KEY = 'nextshop:cart:v1';

const clampQuantity = (quantity: number) =>
  Number.isFinite(quantity) ? Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.floor(quantity))) : 1;

/** Đọc chuỗi JSON đã lưu; dữ liệu hỏng hoặc sai dạng thì bỏ qua từng dòng, không bao giờ ném lỗi. */
export function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const lines: CartLine[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    // Bản cũ lưu phân loại ở `selectedVariant`.
    const { productId, quantity, variant, selectedVariant } = entry as Record<string, unknown>;
    if (typeof quantity !== 'number') continue;
    const chosen = variant || selectedVariant;
    const line = cartLineSchema.safeParse({ productId, quantity: clampQuantity(quantity), ...(chosen ? { variant: chosen } : {}) });
    if (line.success && !lines.some(other => sameCartLine(other, line.data))) lines.push(line.data);
    if (lines.length >= MAX_CART_LINES) break;
  }
  return lines;
}

/** Thêm vào giỏ; dòng đã có thì cộng dồn. Giỏ đầy thì giữ nguyên. */
export function addLine(lines: CartLine[], ref: LineRef, quantity = 1): CartLine[] {
  const current = lines.find(line => sameCartLine(line, ref))?.quantity ?? 0;
  return applyCartChanges(lines, [{ ...ref, quantity: clampQuantity(current + quantity) }]);
}

/** Số lượng < 1 nghĩa là bỏ khỏi giỏ. */
export function setLineQuantity(lines: CartLine[], ref: LineRef, quantity: number): CartLine[] {
  if (!lines.some(line => sameCartLine(line, ref))) return lines;
  return applyCartChanges(lines, [{ ...ref, quantity: quantity >= 1 ? clampQuantity(quantity) : 0 }]);
}

export const removeLine = (lines: CartLine[], ref: LineRef) => setLineQuantity(lines, ref, 0);

/** Đổi phân loại của một dòng, giữ vị trí trong giỏ; đã có dòng của phân loại mới thì gộp số lượng. */
export function setLineVariant(lines: CartLine[], ref: LineRef, variant: string): CartLine[] {
  const line = lines.find(other => sameCartLine(other, ref));
  if (!line || line.variant === variant) return lines;
  const target = { productId: line.productId, variant };
  const merged = lines.find(other => sameCartLine(other, target));
  const next = { ...target, quantity: clampQuantity(line.quantity + (merged?.quantity ?? 0)) };
  return lines.filter(other => other !== merged).map(other => (other === line ? next : other));
}

/** Ghép với danh mục: sản phẩm không còn bán thì ẩn khỏi giỏ. */
export function resolveCart(lines: CartLine[], products: ReadonlyMap<string, Product>): CartItem[] {
  return lines.flatMap(line => {
    const product = products.get(line.productId);
    return product ? [{ product, quantity: line.quantity, selectedVariant: line.variant }] : [];
  });
}

// ---- Kho dùng chung cho useSyncExternalStore (đồng bộ cả giữa các tab) ----
const EMPTY: CartLine[] = [];
let cachedRaw: string | null = null;
let cachedLines: CartLine[] = EMPTY;
let memoryOnly = false;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getCartSnapshot(): CartLine[] {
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

export function writeCart(update: (lines: CartLine[]) => CartLine[]) {
  const current = getCartSnapshot();
  const next = update(current);
  if (next === current) return;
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
