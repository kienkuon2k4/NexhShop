import { z } from 'zod';
import type { ProductDto } from './catalog.ts';

// ---------- Giỏ hàng ----------

/** Bằng số dòng tối đa của một lần đặt hàng (checkoutRequestSchema). */
export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 999;

/** Một dòng giỏ hàng. Giá không bao giờ nằm trong giỏ: luôn lấy từ danh mục. */
export const cartLineSchema = z.object({
  productId: z.string().min(1).max(100),
  /** Phân loại đã chọn; bỏ trống nếu sản phẩm không có phân loại. */
  variant: z.string().trim().min(1).max(100).optional(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});
export type CartLine = z.infer<typeof cartLineSchema>;

/** Gộp giỏ của khách (trong trình duyệt) vào giỏ của tài khoản lúc đăng nhập. */
export const mergeCartRequestSchema = z.object({ lines: z.array(cartLineSchema).max(MAX_CART_LINES) });

/** Đặt số lượng từng dòng; 0 là bỏ khỏi giỏ. */
export const changeCartRequestSchema = z.object({
  changes: z.array(cartLineSchema.extend({ quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY) })).min(1).max(100),
});
export type CartChange = z.infer<typeof changeCartRequestSchema>['changes'][number];

export type CartDto = { lines: CartLine[] };

type LineRef = { productId: string; variant?: string };

export const sameCartLine = (a: LineRef, b: LineRef) => a.productId === b.productId && (a.variant ?? '') === (b.variant ?? '');

const toLine = ({ productId, variant, quantity }: CartChange): CartLine => ({ productId, ...(variant ? { variant } : {}), quantity });

/** Áp các thay đổi lên giỏ; giữ thứ tự cũ, dòng mới thêm vào cuối. Giỏ đầy thì bỏ qua dòng mới. */
export function applyCartChanges(lines: CartLine[], changes: CartChange[]): CartLine[] {
  let next = lines;
  for (const change of changes) {
    const exists = next.some(line => sameCartLine(line, change));
    if (change.quantity < 1) next = next.filter(line => !sameCartLine(line, change));
    else if (exists) next = next.map(line => (sameCartLine(line, change) ? { ...line, quantity: change.quantity } : line));
    else if (next.length < MAX_CART_LINES) next = [...next, toLine(change)];
  }
  return next;
}

/** Gộp hai giỏ: dòng trùng lấy số lượng lớn hơn (gộp lại nhiều lần không làm tăng số lượng). */
export function mergeCarts(base: CartLine[], extra: CartLine[]): CartLine[] {
  return applyCartChanges(base, extra.map(line => {
    const existing = base.find(other => sameCartLine(other, line));
    return { ...line, quantity: Math.max(line.quantity, existing?.quantity ?? 0) };
  }));
}

/** Các thay đổi biến giỏ `before` thành giỏ `after`. */
export function diffCarts(before: CartLine[], after: CartLine[]): CartChange[] {
  const changed = after.filter(line => before.find(other => sameCartLine(other, line))?.quantity !== line.quantity);
  const removed = before.filter(line => !after.some(other => sameCartLine(other, line)));
  return [...removed.map(line => ({ ...line, quantity: 0 })), ...changed];
}

// ---------- Sản phẩm yêu thích ----------

export const MAX_WISHLIST_ITEMS = 200;

/** Sản phẩm đã lưu, mới lưu đứng trước; sản phẩm đã ngừng bán không có trong danh sách. */
export type WishlistDto = { products: ProductDto[] };
