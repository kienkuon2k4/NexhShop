import {
  MAX_WISHLIST_ITEMS, applyCartChanges, mergeCarts, type CartChange, type CartLine, type ProductDto,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '../../data/db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import { findProduct, findProducts } from '../catalog/repository.ts';

// ---- Giỏ hàng của tài khoản ----
// Chỉ lưu sản phẩm, phân loại và số lượng; giá và tồn kho luôn lấy từ danh mục lúc xem và lúc đặt hàng.

export async function readCart(db: Queryable, userId: string): Promise<CartLine[]> {
  const { rows } = await db.query<{ lines: CartLine[] }>(`SELECT lines FROM shopping.carts WHERE user_id = $1`, [userId]);
  return rows[0]?.lines ?? [];
}

/** Sửa giỏ trên khóa dòng: hai thiết bị sửa cùng lúc không ghi đè nhau. */
async function updateCart(db: Db, userId: string, change: (lines: CartLine[]) => CartLine[]): Promise<CartLine[]> {
  return withTransaction(db, async client => {
    await client.query(`INSERT INTO shopping.carts (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
    const { rows: [cart] } = await client.query<{ lines: CartLine[] }>(
      `SELECT lines FROM shopping.carts WHERE user_id = $1 FOR UPDATE`, [userId]);
    const lines = change(cart.lines);
    await client.query(
      `UPDATE shopping.carts SET lines = $2, updated_at = now() WHERE user_id = $1`, [userId, JSON.stringify(lines)]);
    return lines;
  });
}

/** Lúc đăng nhập: gộp giỏ khách trong trình duyệt vào giỏ của tài khoản. */
export const mergeCart = (db: Db, userId: string, lines: CartLine[]) =>
  updateCart(db, userId, saved => mergeCarts(saved, lines));

export const changeCart = (db: Db, userId: string, changes: CartChange[]) =>
  updateCart(db, userId, saved => applyCartChanges(saved, changes));

// ---- Sản phẩm yêu thích ----

export async function listWishlist(db: Queryable, userId: string): Promise<ProductDto[]> {
  const { rows } = await db.query<{ product_id: string }>(
    `SELECT product_id FROM shopping.wishlist_items WHERE user_id = $1 ORDER BY created_at DESC, product_id`, [userId]);
  if (!rows.length) return [];
  return (await findProducts(db, { ids: rows.map(row => row.product_id) })).products;
}

export async function addToWishlist(db: Db, userId: string, productId: string) {
  const product = await findProduct(db, productId);
  if (!product || product.deleted_at || product.hidden_at) throw notFound('sản phẩm');
  const { rows: [{ saved }] } = await db.query<{ saved: number }>(
    `SELECT count(*)::int AS saved FROM shopping.wishlist_items WHERE user_id = $1 AND product_id <> $2`, [userId, productId]);
  if (saved >= MAX_WISHLIST_ITEMS) {
    throw new AppError(409, 'WISHLIST_FULL', `Danh sách yêu thích chỉ chứa tối đa ${MAX_WISHLIST_ITEMS} sản phẩm.`);
  }
  await db.query(
    `INSERT INTO shopping.wishlist_items (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, productId]);
}

export async function removeFromWishlist(db: Queryable, userId: string, productId: string) {
  await db.query(`DELETE FROM shopping.wishlist_items WHERE user_id = $1 AND product_id = $2`, [userId, productId]);
}
