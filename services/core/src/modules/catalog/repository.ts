import {
  FLASH_SALE_ENDED, FLASH_SALE_STARTED, PRODUCT_CHANGED, PRODUCT_REVIEW_REQUESTED, type FlashSaleEndedPayload,
  type FlashSaleStartedPayload, type ModerationEntryDto, type ProductReviewRequestedPayload, type ProductChangedPayload, type ProductDto, type ProductInput,
  type SearchProductDto, type UserDto, type CatalogHomeDto, type CatalogPageDto, type CatalogQuery, type CatalogSort,
  type ProductVariants, listedPrice, productCategorySchema, readVariants,
} from '@nextshop/contracts';
import { enqueueEvent } from '@nextshop/platform/messaging';
import { withTransaction, type Db, type Queryable } from '../../data/db.ts';
import { AppError, forbidden, notFound } from '../../http/errors.ts';
import type { UserDirectory } from '../../clients/users.ts';
import { findShop } from '../shops/repository.ts';

export type ProductRow = {
  id: string;
  seller_id: string;
  shop_name: string;
  title: string;
  price: number;
  flash_sale_price: number | null;
  flash_sale_slot: string | null;
  flash_sale_quota: number | null;
  is_sponsored: boolean;
  data: Record<string, unknown>;
  on_hand: number;
  reserved: number;
  low_stock_threshold: number;
  deleted_at: Date | null;
  version: number;
  hidden_at: Date | null;
  sold_count: number;
  reviews_count: number;
  rating: number | null;
  is_mall: boolean | null;
  /** Số còn bán được của từng phân loại đang bán; null nếu sản phẩm không có phân loại. */
  variant_stock: Record<string, number> | null;
};

// Dùng được cả trong SELECT ... FROM catalog.products lẫn RETURNING của INSERT/UPDATE catalog.products.
const COLUMNS = `id, seller_id, shop_name, title, price, flash_sale_price, flash_sale_slot, flash_sale_quota, is_sponsored,
  data, on_hand, reserved, low_stock_threshold, deleted_at, version, hidden_at, sold_count,
  (SELECT count(*)::int FROM reviews.reviews r WHERE r.product_id = products.id) AS reviews_count,
  (SELECT round(avg(r.rating), 1)::float8 FROM reviews.reviews r WHERE r.product_id = products.id) AS rating,
  (SELECT s.is_mall FROM shops.shops s WHERE s.seller_id = products.seller_id) AS is_mall,
  (SELECT jsonb_object_agg(v.label, v.on_hand - v.reserved) FROM catalog.variant_stock v
   WHERE v.product_id = products.id AND v.active) AS variant_stock`;

// Các trường server quản lý ở cột riêng (hoặc tính ra), không lưu trong `data`.
// Flash sale và tài trợ chỉ đổi qua module khuyến mãi; điểm đánh giá tính từ module reviews; nhãn "Chính hãng" theo gian hàng.
const MANAGED_KEYS = [
  'id', 'sellerId', 'shopName', 'price', 'isFlashSale', 'flashSalePrice', 'flashSaleSlot', 'flashSaleRemaining',
  'isSponsored', 'boostBudgetDaily', 'stockQuantity', 'inStock', 'lowStockThreshold', 'reviews', 'reviewsCount', 'rating',
  'soldCount', 'soldCountMonth', 'isMall', 'shopeeMall',
] as const;

export function toProductDto(row: ProductRow): ProductDto {
  const available = row.on_hand - row.reserved;
  const { variants: stored, ...data } = row.data;
  const variants = readVariants(stored);
  return {
    ...data,
    ...(variants ? {
      variants: {
        ...variants,
        options: variants.options.map(option => ({ ...option, stockQuantity: row.variant_stock?.[option.label] ?? 0 })),
      },
    } : {}),
    id: row.id,
    title: row.title,
    price: row.price,
    sellerId: row.seller_id,
    shopName: row.shop_name,
    isFlashSale: row.flash_sale_price !== null,
    ...(row.flash_sale_price !== null ? {
      flashSalePrice: row.flash_sale_price,
      ...(row.flash_sale_slot ? { flashSaleSlot: row.flash_sale_slot } : {}),
      ...(row.flash_sale_quota !== null ? { flashSaleRemaining: row.flash_sale_quota } : {}),
    } : {}),
    isSponsored: row.is_sponsored,
    stockQuantity: available,
    inStock: available > 0,
    lowStockThreshold: row.low_stock_threshold,
    rating: row.rating ?? 0,
    reviewsCount: row.reviews_count,
    soldCount: row.sold_count,
    isMall: row.is_mall ?? false,
  } as ProductDto;
}

export function displayData(input: Record<string, unknown>) {
  const data = { ...input };
  for (const key of MANAGED_KEYS) delete data[key];
  // Tồn kho của phân loại nằm ở bảng variant_stock.
  const variants = readVariants(data.variants);
  if (variants) data.variants = { ...variants, options: variants.options.map(({ label, price }) => ({ label, price })) };
  return data;
}

const VISIBLE = `deleted_at IS NULL AND hidden_at IS NULL`;

const ORDER_BY: Record<CatalogSort, string> = {
  featured: 'is_sponsored DESC, created_at DESC, id',
  newest: 'created_at DESC, id',
  best_selling: 'sold_count DESC, created_at DESC, id',
  price_asc: 'coalesce(flash_sale_price, price), id',
  price_desc: 'coalesce(flash_sale_price, price) DESC, id',
  rating: 'rating DESC NULLS LAST, sold_count DESC, id',
};

/** Sản phẩm đang bán theo bộ lọc, sắp xếp và phân trang. Nêu `ids` thì trả theo đúng thứ tự đã nêu. */
export async function findProducts(db: Queryable, query: Partial<CatalogQuery> = {}): Promise<CatalogPageDto> {
  const filter = `${VISIBLE}
    AND ($1::text[] IS NULL OR id = ANY($1))
    AND ($2::text IS NULL OR data->>'category' = $2)
    AND ($3::text IS NULL OR seller_id = $3)
    AND (NOT $4::boolean OR flash_sale_price IS NOT NULL)
    AND ($5::bigint IS NULL OR coalesce(flash_sale_price, price) >= $5)
    AND ($6::bigint IS NULL OR coalesce(flash_sale_price, price) <= $6)
    AND ($7::int IS NULL OR (SELECT round(avg(r.rating), 1) FROM reviews.reviews r WHERE r.product_id = products.id) >= $7)
    AND (NOT $8::boolean OR on_hand > reserved)
    AND (NOT $9::boolean OR EXISTS (SELECT 1 FROM shops.shops s WHERE s.seller_id = products.seller_id AND s.is_mall))`;
  const params = [query.ids ?? null, query.category ?? null, query.sellerId ?? null, query.flash ?? false,
    query.minPrice ?? null, query.maxPrice ?? null, query.minRating ?? null, query.inStock ?? false, query.mall ?? false];
  const { rows } = await db.query<ProductRow & { total: number }>(`
    SELECT ${COLUMNS}, count(*) OVER ()::int AS total FROM catalog.products WHERE ${filter}
    ORDER BY ${query.ids ? 'array_position($1::text[], id)' : ORDER_BY[query.sort ?? 'newest']}
    LIMIT $10 OFFSET $11`, [...params, query.limit ?? null, query.offset ?? 0]);
  if (rows.length || !query.offset) return { products: rows.map(toProductDto), total: rows[0]?.total ?? 0 };
  // Trang vượt quá số sản phẩm: vẫn báo đúng tổng để giao diện quay về trang cuối.
  const { rows: [{ total }] } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM catalog.products WHERE ${filter}`, params);
  return { products: [], total };
}

/** Sản phẩm đang bán theo đường dẫn. Slug do người bán gửi nên có thể trùng: sản phẩm đăng trước được giữ đường dẫn. */
export async function findProductBySlug(db: Queryable, slug: string): Promise<ProductDto | null> {
  const { rows } = await db.query<ProductRow>(
    `SELECT ${COLUMNS} FROM catalog.products WHERE ${VISIBLE} AND data->>'slug' = $1 ORDER BY created_at, id LIMIT 1`, [slug]);
  return rows[0] ? toProductDto(rows[0]) : null;
}

/** Số liệu các sản phẩm đang bán của một gian hàng. */
export async function shopStats(db: Queryable, sellerId: string) {
  const { rows: [row] } = await db.query<{ products: number; sold: number; reviews: number; rating: number | null }>(`
    SELECT count(*)::int AS products, coalesce(sum(sold_count), 0)::int AS sold, coalesce(sum(reviews_count), 0)::int AS reviews,
      round(sum(rating * reviews_count)::numeric / nullif(sum(reviews_count), 0), 1)::float8 AS rating
    FROM (SELECT ${COLUMNS} FROM catalog.products WHERE ${VISIBLE} AND seller_id = $1) AS selling`, [sellerId]);
  return { productCount: row.products, soldCount: row.sold, reviewsCount: row.reviews, rating: row.rating };
}

/** Các khối của trang chủ: nổi bật, flash sale và vài sản phẩm mỗi ngành hàng. */
export async function homeSections(db: Queryable): Promise<CatalogHomeDto> {
  const categories = productCategorySchema.options;
  const [featured, flash, ...pages] = await Promise.all([
    findProducts(db, { sort: 'featured', limit: 12 }),
    findProducts(db, { flash: true, limit: 4 }),
    ...categories.map(category => findProducts(db, { category, sort: 'featured', limit: 4 })),
  ]);
  return {
    featured: featured.products,
    flashSales: flash.products,
    categories: categories.map((category, index) => ({ category, ...pages[index] })),
  };
}

/** Khóa các sản phẩm (theo thứ tự id để tránh deadlock) trong transaction của nơi gọi. */
export async function lockProducts(client: Queryable, ids: string[]): Promise<Map<string, ProductRow>> {
  const { rows } = await client.query<ProductRow>(
    `SELECT ${COLUMNS} FROM catalog.products WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [[...new Set(ids)]]);
  return new Map(rows.map(row => [row.id, row]));
}

async function lockOne(client: Queryable, id: string) {
  return (await lockProducts(client, [id])).get(id) ?? null;
}

/** Người bán chỉ sửa sản phẩm của mình; quản trị viên sửa được mọi sản phẩm. */
function assertCanManage(actor: UserDto, row: ProductRow) {
  if (actor.role === 'ADMIN') return;
  if (actor.role !== 'SELLER' || row.seller_id !== actor.id) throw forbidden();
}

/**
 * Tạo hoặc sửa sản phẩm.
 * - Người bán tạo sản phẩm cho chính mình. Flash sale và đẩy top không đổi ở đây (xem module promotions).
 * - Quản trị viên (duyệt nội dung, duyệt flash sale) phải nêu sellerId khi tạo mới.
 * - Người bán phải có gian hàng; tên shop trên sản phẩm luôn là tên gian hàng.
 * - Tồn kho theo phân loại: xem syncVariantStock.
 * - `stockQuantity` chỉ dùng làm tồn kho ban đầu khi tạo mới. Sản phẩm đã có đổi tồn kho qua adjustStock
 *   (số chênh lệch), để bản sản phẩm cũ trên màn hình không ghi đè hàng vừa được giữ cho đơn.
 * - Mỗi lần lưu là một phiên bản mới (catalog.product_versions). `review: true` (người bán đăng, có bật AI):
 *   phiên bản chờ kiểm duyệt AI chạy nền (xem review.ts); nếu bị gắn cờ, sản phẩm quay về phiên bản sạch trước đó.
 */
export async function upsertProduct(db: Db, actor: UserDto, id: string, input: ProductInput & Record<string, unknown>,
  { review = false }: { review?: boolean } = {}) {
  return withTransaction(db, async client => {
    const existing = await lockOne(client, id);
    if (existing?.deleted_at) throw new AppError(409, 'PRODUCT_DELETED', 'Sản phẩm đã bị xóa.');
    if (existing) assertCanManage(actor, existing);

    let sellerId: string;
    if (existing) sellerId = existing.seller_id;
    else if (actor.role === 'SELLER') sellerId = actor.id;
    else if (actor.role === 'ADMIN' && input.sellerId) sellerId = input.sellerId;
    else if (actor.role === 'ADMIN') throw new AppError(400, 'SELLER_REQUIRED', 'Thiếu người bán của sản phẩm.');
    else throw forbidden();

    // Tên shop lấy từ gian hàng của người bán (module shops), không tin giá trị client gửi.
    const shop = await findShop(client, sellerId);
    if (!shop) throw new AppError(409, 'SHOP_REQUIRED', 'Người bán chưa có gian hàng được duyệt.');
    const onHand = existing ? existing.on_hand : input.stockQuantity ?? 0;
    const shopName = shop.shopName;

    const { rows: [{ next }] } = await client.query<{ next: number }>(`
      SELECT coalesce(max(version), 0) + 1 AS next FROM catalog.product_versions WHERE product_id = $1`, [id]);
    await client.query(`
      INSERT INTO catalog.products (id, seller_id, shop_name, title, price, data, on_hand, version)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (id) DO UPDATE SET
        shop_name = excluded.shop_name, title = excluded.title, price = excluded.price,
        data = excluded.data, on_hand = excluded.on_hand, version = excluded.version, hidden_at = NULL, updated_at = now()`,
    [id, sellerId, shopName, input.title, listedPrice({ price: input.price, variants: readVariants(input.variants) }),
      displayData(input), onHand, next]);
    await syncVariantStock(client, id, readVariants(input.variants));
    // Phiên bản cũ chưa kiểm xong không cần kiểm nữa: không bao giờ được khôi phục về nó.
    await client.query(`
      UPDATE catalog.product_versions SET review = 'SUPERSEDED', reviewed_at = now()
      WHERE product_id = $1 AND review = 'CHECKING'`, [id]);
    await client.query(`
      INSERT INTO catalog.product_versions (product_id, version, submitted_by, payload, review)
      VALUES ($1, $2, $3, $4, $5)`, [id, next, actor.id, input, review ? 'CHECKING' : 'SKIPPED']);
    if (review) {
      const payload: ProductReviewRequestedPayload = { productId: id, version: next };
      await enqueueEvent(client, { producer: 'core', type: PRODUCT_REVIEW_REQUESTED, payload });
    }
    await productsChanged(client, [id]);
    return toProductDto((await findProduct(client, id))!);
  });
}

/**
 * Kiểm tra quyền trước khi gửi nội dung đi kiểm duyệt, để không xếp hàng nội dung người gửi không được phép đăng.
 * Trả về 'create' hoặc 'edit'.
 */
export async function assertCanSubmit(db: Queryable, actor: UserDto, id: string): Promise<'create' | 'edit'> {
  const existing = await findProduct(db, id);
  if (existing?.deleted_at) throw new AppError(409, 'PRODUCT_DELETED', 'Sản phẩm đã bị xóa.');
  if (existing) {
    assertCanManage(actor, existing);
    return 'edit';
  }
  if (actor.role !== 'SELLER') throw forbidden();
  if (!await findShop(db, actor.id)) throw new AppError(409, 'SHOP_REQUIRED', 'Người bán chưa có gian hàng được duyệt.');
  return 'create';
}

/** Đăng sản phẩm đã được quản trị viên duyệt, với quyền của người bán đã gửi. */
export async function publishApproved(db: Db, users: UserDirectory, entry: ModerationEntryDto) {
  const seller = (await users.findUsers([entry.submittedBy])).get(entry.submittedBy);
  if (!seller) throw notFound('người bán');
  return upsertProduct(db, seller, entry.targetId, entry.payload as ProductInput & Record<string, unknown>);
}

export async function deleteProduct(db: Db, actor: UserDto, id: string) {
  await withTransaction(db, async client => {
    const existing = await lockOne(client, id);
    if (!existing || existing.deleted_at) throw notFound('sản phẩm');
    assertCanManage(actor, existing);
    await client.query(`UPDATE catalog.products SET deleted_at = now(), updated_at = now() WHERE id = $1`, [id]);
    await productsChanged(client, [id]);
  });
}

/** Nhập thêm (delta > 0) hoặc giảm tồn kho (của một phân loại, nếu sản phẩm có phân loại); không giảm dưới số đã giữ cho đơn. */
export async function adjustStock(db: Db, actor: UserDto, id: string, delta: number, variant?: string) {
  return withTransaction(db, async client => {
    const existing = await lockOne(client, id);
    if (!existing || existing.deleted_at) throw notFound('sản phẩm');
    assertCanManage(actor, existing);
    const variants = await lockVariantStock(client, [id]);
    if (variants.size && !variant) throw new AppError(400, 'VARIANT_REQUIRED', 'Hãy chọn phân loại cần đổi tồn kho.');
    const stock = variant ? variants.get(stockKey(id, variant)) : existing;
    if (!stock) throw new AppError(409, 'VARIANT_UNAVAILABLE', `Phân loại "${variant}" không còn bán.`);
    if (stock.on_hand + delta < stock.reserved) {
      throw new AppError(409, 'STOCK_BELOW_RESERVED',
        `Chỉ giảm được tối đa ${stock.on_hand - stock.reserved} sản phẩm (phần còn lại đã giữ cho đơn hàng).`);
    }
    if (variant) {
      await client.query(`UPDATE catalog.variant_stock SET on_hand = on_hand + $3 WHERE product_id = $1 AND label = $2`,
        [id, variant, delta]);
    }
    await client.query(`UPDATE catalog.products SET on_hand = on_hand + $2, updated_at = now() WHERE id = $1`, [id, delta]);
    return toProductDto((await findProduct(client, id))!);
  });
}

export async function setLowStockThreshold(db: Db, actor: UserDto, id: string, threshold: number) {
  return withTransaction(db, async client => {
    const existing = await lockOne(client, id);
    if (!existing || existing.deleted_at) throw notFound('sản phẩm');
    assertCanManage(actor, existing);
    const { rows } = await client.query<ProductRow>(
      `UPDATE catalog.products SET low_stock_threshold = $2, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
      [id, threshold]);
    return toProductDto(rows[0]);
  });
}

// ---- Thao tác tồn kho cho module đơn hàng (chạy trong transaction của đơn, sau lockProducts) ----

export type StockLine = { productId: string; variant?: string | null; quantity: number };
export type VariantStock = { product_id: string; label: string; on_hand: number; reserved: number };

export const stockKey = (productId: string, variant: string) => JSON.stringify([productId, variant]);

/**
 * Tồn kho các phân loại đang bán của các sản phẩm, theo stockKey. Gọi sau khi đã khóa sản phẩm: câu truy vấn riêng nên
 * đọc được số mới nhất (truy vấn con trong câu khóa sản phẩm có thể đọc số từ trước khi chờ khóa).
 */
export async function lockVariantStock(client: Queryable, productIds: string[]) {
  const { rows } = await client.query<VariantStock>(`
    SELECT product_id, label, on_hand, reserved FROM catalog.variant_stock
    WHERE product_id = ANY($1) AND active ORDER BY product_id, label FOR UPDATE`, [productIds]);
  return new Map(rows.map(row => [stockKey(row.product_id, row.label), row]));
}

/** Chia đều một số lượng; phần lẻ vào các phần đầu. */
const splitEvenly = (quantity: number, parts: number) =>
  Array.from({ length: parts }, (_, index) => Math.floor(quantity / parts) + (index < quantity % parts ? 1 : 0));

/**
 * Hàng của đơn cũ không ghi phân loại quay về kho: chia đều cho các phân loại đang bán (sản phẩm không có phân loại thì
 * không cần làm gì). Không biết đúng phân loại nào, nhưng hàng vẫn bán tiếp được và người bán chỉnh lại sau.
 */
async function spreadToVariants(client: Queryable, productId: string, quantity: number) {
  const variants = [...(await lockVariantStock(client, [productId])).values()];
  for (const [index, share] of splitEvenly(quantity, variants.length).entries()) {
    if (!share) continue;
    await client.query(`UPDATE catalog.variant_stock SET on_hand = on_hand + $3 WHERE product_id = $1 AND label = $2`,
      [productId, variants[index].label, share]);
  }
}

/**
 * Khớp bảng tồn kho với danh sách phân loại vừa lưu của sản phẩm (null: không còn phân loại).
 * - Phân loại đang bán giữ nguyên số (chỉ đổi qua adjustStock); phân loại mới lấy `stockQuantity`, không nêu thì lấy
 *   lại số cũ (từng bán) hoặc 0.
 * - Lần đầu có phân loại mà không nêu số nào: chia đều số còn bán được của sản phẩm.
 * - Phân loại bị bỏ ngừng bán nhưng giữ dòng cho đơn chưa giao. Bỏ hết phân loại thì hàng gộp về sản phẩm.
 */
export async function syncVariantStock(client: Queryable, productId: string, variants: ProductVariants | null) {
  const labels = variants?.options.map(option => option.label) ?? [];
  let stocks: Array<number | null> = variants?.options.map(option => option.stockQuantity ?? null) ?? [];
  if (labels.length && stocks.every(value => value === null)) {
    const { rows: [fresh] } = await client.query<{ available: number }>(`
      SELECT on_hand - reserved AS available FROM catalog.products
      WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM catalog.variant_stock WHERE product_id = $1)`, [productId]);
    if (fresh) {
      stocks = splitEvenly(fresh.available, labels.length);
    }
  }
  await client.query(`
    UPDATE catalog.variant_stock SET active = FALSE WHERE product_id = $1 AND active AND NOT label = ANY($2)`, [productId, labels]);
  if (!labels.length) return;
  await client.query(`
    INSERT INTO catalog.variant_stock AS v (product_id, label, on_hand)
    SELECT $1, label, coalesce(stock, 0) FROM unnest($2::text[], $3::int[]) AS given(label, stock)
    ON CONFLICT (product_id, label) DO UPDATE SET active = TRUE, on_hand = CASE
      WHEN v.active OR ($3::int[])[array_position($2::text[], v.label)] IS NULL THEN v.on_hand
      ELSE v.reserved + excluded.on_hand END`, [productId, labels, stocks]);
  await client.query(`
    UPDATE catalog.products SET on_hand = reserved + (
      SELECT sum(on_hand - reserved)::int FROM catalog.variant_stock WHERE product_id = $1 AND active) WHERE id = $1`, [productId]);
}

/** Giữ hàng cho đơn mới. Nơi gọi đã kiểm tra đủ hàng; CHECK của bảng chặn mọi trường hợp vượt tồn. */
export async function reserveStock(client: Queryable, { productId, variant, quantity }: StockLine) {
  await client.query(`UPDATE catalog.products SET reserved = reserved + $2 WHERE id = $1`, [productId, quantity]);
  if (!variant) return;
  await client.query(`UPDATE catalog.variant_stock SET reserved = reserved + $3 WHERE product_id = $1 AND label = $2`,
    [productId, variant, quantity]);
}

/**
 * Hàng của dòng này thuộc phần bán được của sản phẩm: sản phẩm không có phân loại, phân loại đó đang bán, hoặc đơn
 * cũ không ghi phân loại (xem spreadToVariants). Phân loại đã bỏ thì hàng về kho cũng không bán được, không cộng vào sản phẩm.
 */
const SELLABLE = `($3::text IS NULL OR NOT EXISTS (SELECT 1 FROM catalog.variant_stock v WHERE v.product_id = $1 AND v.active)
  OR EXISTS (SELECT 1 FROM catalog.variant_stock v WHERE v.product_id = $1 AND v.active AND v.label = $3::text))`;

/** Đơn bị hủy: trả lại phần đã giữ. */
export async function releaseStock(client: Queryable, { productId, variant, quantity }: StockLine) {
  await client.query(`
    UPDATE catalog.products SET reserved = reserved - $2, on_hand = on_hand - CASE WHEN ${SELLABLE} THEN 0 ELSE $2 END
    WHERE id = $1`, [productId, quantity, variant ?? null]);
  if (!variant) return spreadToVariants(client, productId, quantity);
  await client.query(`UPDATE catalog.variant_stock SET reserved = reserved - $3 WHERE product_id = $1 AND label = $2`,
    [productId, variant, quantity]);
}

/** Đơn đã giao cho vận chuyển: hàng rời kho và được tính là đã bán. */
export async function shipStock(client: Queryable, { productId, variant, quantity }: StockLine) {
  await client.query(`
    UPDATE catalog.products SET reserved = reserved - $2, on_hand = on_hand - $2, sold_count = sold_count + $2
    WHERE id = $1`, [productId, quantity]);
  if (!variant) return;
  await client.query(`
    UPDATE catalog.variant_stock SET reserved = reserved - $3, on_hand = on_hand - $3 WHERE product_id = $1 AND label = $2`,
  [productId, variant, quantity]);
}

/** Hàng trả về được nhập lại kho (đúng phân loại). Trả về false nếu sản phẩm hoặc phân loại không còn trong danh mục. */
export async function restockReturned(client: Queryable, { productId, variant, quantity }: StockLine) {
  const { rowCount } = await client.query(`
    UPDATE catalog.products SET on_hand = on_hand + $2, updated_at = now()
    WHERE id = $1 AND deleted_at IS NULL AND ${SELLABLE}`, [productId, quantity, variant ?? null]);
  if (rowCount !== 1) return false;
  if (variant) {
    await client.query(`UPDATE catalog.variant_stock SET on_hand = on_hand + $3 WHERE product_id = $1 AND label = $2 AND active`,
      [productId, variant, quantity]);
  } else await spreadToVariants(client, productId, quantity);
  return true;
}

/** Hàng đã xuất nhưng giao không thành công, quay về shop: nhập lại kho và không tính là đã bán nữa. */
export async function unshipStock(client: Queryable, line: StockLine) {
  await restockReturned(client, line);
  await client.query(`UPDATE catalog.products SET sold_count = GREATEST(sold_count - $2, 0) WHERE id = $1`, [line.productId, line.quantity]);
}

// ---- Khuyến mãi (module promotions gọi, trong transaction của nơi gọi) ----

// Thời điểm lấy bằng clock_timestamp() sau khi đã khóa dòng sản phẩm (nơi gọi khóa trước): các lần bật/tắt của cùng
// sản phẩm có thời điểm tăng dần đúng thứ tự xảy ra, để ordering bỏ qua sự kiện cũ đến muộn.
/** Bật flash sale cho sản phẩm. quota: số suất giá flash sale (null: không giới hạn). */
export async function startFlashSale(client: Queryable, productId: string, sale: { price: number; slot: string; quota: number | null }) {
  const { rows: [{ at }] } = await client.query<{ at: Date }>(`
    UPDATE catalog.products SET flash_sale_price = $2, flash_sale_slot = $3, flash_sale_quota = $4, updated_at = now()
    WHERE id = $1 RETURNING clock_timestamp() AS at`, [productId, sale.price, sale.slot, sale.quota]);
  const payload: FlashSaleStartedPayload = { productId, quota: sale.quota, startedAt: at.toISOString() };
  await enqueueEvent(client, { producer: 'core', type: FLASH_SALE_STARTED, payload });
  await productsChanged(client, [productId]);
}

export async function endFlashSale(client: Queryable, productId: string) {
  const { rows: [{ at }] } = await client.query<{ at: Date }>(`
    UPDATE catalog.products SET flash_sale_price = NULL, flash_sale_slot = NULL, flash_sale_quota = NULL, updated_at = now()
    WHERE id = $1 RETURNING clock_timestamp() AS at`, [productId]);
  const payload: FlashSaleEndedPayload = { productId, endedAt: at.toISOString() };
  await enqueueEvent(client, { producer: 'core', type: FLASH_SALE_ENDED, payload });
  await productsChanged(client, [productId]);
}

/**
 * Trừ suất flash sale khi đặt hàng (sản phẩm đã được khóa). Hết suất thì sản phẩm về giá thường.
 * Trả về true nếu lần trừ này làm flash sale kết thúc.
 */
export async function consumeFlashSaleQuota(client: Queryable, productId: string, quantity: number) {
  const { rows: [row] } = await client.query<{ flash_sale_quota: number | null }>(`
    UPDATE catalog.products SET flash_sale_quota = flash_sale_quota - $2
    WHERE id = $1 AND flash_sale_quota IS NOT NULL RETURNING flash_sale_quota`, [productId, quantity]);
  if (row?.flash_sale_quota === 0) {
    await endFlashSale(client, productId);
    return true;
  }
  return false;
}

export async function setSponsored(client: Queryable, productId: string, sponsored: boolean) {
  await client.query(`UPDATE catalog.products SET is_sponsored = $2 WHERE id = $1`, [productId, sponsored]);
  await productsChanged(client, [productId]);
}

// ---- Tìm kiếm (service search) ----

/**
 * Báo service search cập nhật index (qua outbox, trong transaction của thay đổi).
 * Gọi ở mọi chỗ đổi dữ liệu tìm kiếm: tạo/sửa/xóa, giá flash sale, tài trợ, đánh giá. Tồn kho không nằm trong index.
 */
export async function productsChanged(client: Queryable, productIds: string[]) {
  for (let start = 0; start < productIds.length; start += 1000) {
    const payload: ProductChangedPayload = { productIds: productIds.slice(start, start + 1000) };
    await enqueueEvent(client, { producer: 'core', type: PRODUCT_CHANGED, payload });
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Dữ liệu tìm kiếm của các sản phẩm còn bán (ids không có: toàn bộ danh mục). Id không có trong kết quả là đã xóa/ẩn. */
export async function searchDocuments(db: Queryable, ids?: string[]): Promise<SearchProductDto[]> {
  const { rows } = await db.query<ProductRow & { updated_at: Date }>(`
    SELECT ${COLUMNS}, updated_at FROM catalog.products
    WHERE ${VISIBLE} AND ($1::text[] IS NULL OR id = ANY($1)) ORDER BY id`, [ids ?? null]);
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    brand: text(row.data.brand),
    category: text(row.data.category),
    categoryName: text(row.data.categoryName),
    shopName: row.shop_name,
    sellerId: row.seller_id,
    bulletPoints: Array.isArray(row.data.bulletPoints) ? row.data.bulletPoints.filter(item => typeof item === 'string') : [],
    description: text(row.data.fullDescription).slice(0, 2000),
    price: row.flash_sale_price ?? row.price,
    rating: row.rating ?? 0,
    isSponsored: row.is_sponsored,
    isFlashSale: row.flash_sale_price !== null,
    updatedAt: row.updated_at.toISOString(),
  }));
}

/** Tên, ảnh, người bán của các sản phẩm đang bán. */
export async function productCards(db: Queryable, ids: string[]) {
  if (!ids.length) return [];
  const { rows } = await db.query<{ id: string; seller_id: string; title: string; slug: string | null; image: string | null }>(`
    SELECT id, seller_id, title, data->>'slug' AS slug, data->>'image' AS image FROM catalog.products
    WHERE ${VISIBLE} AND id = ANY($1)`, [ids]);
  return rows.map(({ seller_id, ...card }) => ({ ...card, sellerId: seller_id }));
}

export async function findProduct(db: Queryable, id: string): Promise<ProductRow | null> {
  const { rows } = await db.query<ProductRow>(`SELECT ${COLUMNS} FROM catalog.products WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export { lockOne as lockProduct };
