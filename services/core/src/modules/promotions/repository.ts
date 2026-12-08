import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  DEFAULT_VOUCHER_DAYS,
  flashSalePrice,
  type BoostDto,
  type FlashSaleRequestDto,
  type UserDto,
  type VoucherDto,
  type boostInputSchema,
  type flashSaleRequestInputSchema,
  type shopVoucherInputSchema,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '../../data/db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import * as catalog from '../catalog/repository.ts';
import { findShop } from '../shops/repository.ts';

type VoucherRow = {
  code: string;
  title: string;
  seller_id: string | null;
  shop_name: string | null;
  discount_type: VoucherDto['discountType'];
  discount_value: number;
  min_order_value: number;
  max_discount_amount: number | null;
  freeship_max_amount: number | null;
  usage_limit: number;
  used_count: number;
  starts_at: Date;
  ends_at: Date;
  status: VoucherDto['status'];
};

const toVoucher = (row: VoucherRow): VoucherDto => ({
  code: row.code,
  title: row.title,
  sellerId: row.seller_id,
  shopName: row.shop_name,
  discountType: row.discount_type,
  discountValue: row.discount_value,
  minOrderValue: row.min_order_value,
  maxDiscountAmount: row.max_discount_amount,
  freeshipMaxAmount: row.freeship_max_amount,
  usageLimit: row.usage_limit,
  usedCount: row.used_count,
  startsAt: row.starts_at.toISOString(),
  endsAt: row.ends_at.toISOString(),
  // Voucher quá hạn hiển thị là hết hạn, không cần job cập nhật trạng thái.
  status: row.status === 'ACTIVE' && row.ends_at.getTime() < Date.now() ? 'EXPIRED' : row.status,
});

/** Voucher đang dùng được (còn hạn, còn lượt), để hiển thị gợi ý khi thanh toán. */
export async function listActiveVouchers(db: Queryable): Promise<VoucherDto[]> {
  const { rows } = await db.query<VoucherRow>(`
    SELECT * FROM promotions.vouchers
    WHERE status = 'ACTIVE' AND now() BETWEEN starts_at AND ends_at AND used_count < usage_limit
    ORDER BY seller_id NULLS FIRST, code`);
  return rows.map(toVoucher);
}

/** Khóa voucher trong transaction đặt hàng để đếm lượt dùng không bị vượt khi đặt đồng thời. */
export async function lockVoucher(client: Queryable, code: string): Promise<VoucherDto | null> {
  const { rows } = await client.query<VoucherRow>(
    `SELECT * FROM promotions.vouchers WHERE code = $1 FOR UPDATE`, [code]);
  return rows[0] ? toVoucher(rows[0]) : null;
}

export async function consumeVoucher(client: Queryable, code: string) {
  await client.query(`UPDATE promotions.vouchers SET used_count = used_count + 1 WHERE code = $1`, [code]);
}

export async function upsertVoucher(db: Queryable, voucher: Omit<VoucherDto, 'usedCount' | 'status'> & { usedCount?: number }) {
  await db.query(`
    INSERT INTO promotions.vouchers (code, title, seller_id, shop_name, discount_type, discount_value, min_order_value,
      max_discount_amount, freeship_max_amount, usage_limit, used_count, starts_at, ends_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (code) DO NOTHING`,
  [voucher.code, voucher.title, voucher.sellerId, voucher.shopName, voucher.discountType, voucher.discountValue,
    voucher.minOrderValue, voucher.maxDiscountAmount, voucher.freeshipMaxAmount, voucher.usageLimit,
    voucher.usedCount ?? 0, voucher.startsAt, voucher.endsAt]);
}

// ---------- Voucher của shop ----------

/** Người bán phải có gian hàng mới dùng được công cụ marketing. */
async function requireShop(db: Queryable, seller: UserDto) {
  const shop = await findShop(db, seller.id);
  if (!shop) throw new AppError(409, 'SHOP_REQUIRED', 'Người bán chưa có gian hàng được duyệt.');
  return shop;
}

export async function listShopVouchers(db: Queryable, sellerId: string): Promise<VoucherDto[]> {
  const { rows } = await db.query<VoucherRow>(
    `SELECT * FROM promotions.vouchers WHERE seller_id = $1 ORDER BY created_at DESC, code`, [sellerId]);
  return rows.map(toVoucher);
}

type ShopVoucherInput = z.output<typeof shopVoucherInputSchema>;

export async function createShopVoucher(db: Db, seller: UserDto, input: ShopVoucherInput, now = new Date()) {
  const shop = await requireShop(db, seller);
  const startsAt = input.startsAt ? new Date(input.startsAt) : now;
  const endsAt = input.endsAt ? new Date(input.endsAt) : new Date(startsAt.getTime() + DEFAULT_VOUCHER_DAYS * 86_400_000);
  if (endsAt <= now) throw new AppError(400, 'VALIDATION_ERROR', 'Ngày kết thúc phải ở tương lai.');
  try {
    const { rows } = await db.query<VoucherRow>(`
      INSERT INTO promotions.vouchers (code, title, seller_id, shop_name, discount_type, discount_value, min_order_value,
        max_discount_amount, freeship_max_amount, usage_limit, starts_at, ends_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [input.code, input.title, seller.id, shop.shopName, input.discountType, input.discountValue, input.minOrderValue,
      input.discountType === 'PERCENT' ? input.maxDiscountAmount ?? null : null,
      input.discountType === 'FREESHIP' ? input.discountValue : null,
      input.usageLimit, startsAt, endsAt]);
    return toVoucher(rows[0]);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new AppError(409, 'VOUCHER_CODE_TAKEN', `Mã "${input.code}" đã được sử dụng. Vui lòng chọn mã khác.`);
    }
    throw error;
  }
}

export async function setShopVoucherStatus(db: Queryable, seller: UserDto, code: string, status: 'ACTIVE' | 'PAUSED') {
  const { rows } = await db.query<VoucherRow>(`
    UPDATE promotions.vouchers SET status = $3 WHERE code = $1 AND seller_id = $2 RETURNING *`,
  [code.toUpperCase(), seller.id, status]);
  if (!rows[0]) throw notFound('voucher');
  return toVoucher(rows[0]);
}

// ---------- Flash sale ----------

type FlashSaleRow = {
  id: string; seller_id: string; shop_name: string; product_id: string; product_title: string; product_image: string | null;
  slot_name: string; original_price: number; discount_percent: number; flash_price: number; quantity_committed: number;
  sold_count: number; status: FlashSaleRequestDto['status']; reject_reason: string | null; created_at: Date;
  decided_at: Date | null;
};

const toFlashSale = (row: FlashSaleRow): FlashSaleRequestDto => ({
  id: row.id,
  sellerId: row.seller_id,
  shopName: row.shop_name,
  productId: row.product_id,
  productTitle: row.product_title,
  productImage: row.product_image,
  slotName: row.slot_name,
  originalPrice: row.original_price,
  discountPercent: row.discount_percent,
  flashPrice: row.flash_price,
  quantityCommitted: row.quantity_committed,
  soldCount: row.sold_count,
  status: row.status,
  rejectReason: row.reject_reason,
  createdAt: row.created_at.toISOString(),
  decidedAt: row.decided_at?.toISOString() ?? null,
});

export async function listFlashSales(db: Queryable, filter: { sellerId?: string; id?: string } = {}) {
  const { rows } = await db.query<FlashSaleRow>(`
    SELECT * FROM promotions.flash_sale_requests
    WHERE ($1::text IS NULL OR seller_id = $1) AND ($2::text IS NULL OR id = $2)
    ORDER BY (status = 'PENDING') DESC, created_at DESC LIMIT 500`, [filter.sellerId ?? null, filter.id ?? null]);
  return rows.map(toFlashSale);
}

type FlashSaleInput = z.output<typeof flashSaleRequestInputSchema>;

/** Người bán đăng ký flash sale cho sản phẩm của mình; giá flash sale tính từ giá hiện tại. */
export async function requestFlashSale(db: Db, seller: UserDto, input: FlashSaleInput) {
  const shop = await requireShop(db, seller);
  const product = await catalog.findProduct(db, input.productId);
  if (!product || product.deleted_at || product.seller_id !== seller.id) throw notFound('sản phẩm');
  const available = product.on_hand - product.reserved;
  if (input.quantityCommitted > available) {
    throw new AppError(409, 'NOT_ENOUGH_STOCK', `Số lượng cam kết vượt tồn kho hiện có (${available} sản phẩm).`);
  }
  const id = `fs-${randomUUID()}`;
  const image = typeof product.data.image === 'string' && product.data.image.length <= 2048 ? product.data.image : null;
  try {
    await db.query(`
      INSERT INTO promotions.flash_sale_requests (id, seller_id, shop_name, product_id, product_title, product_image,
        slot_name, original_price, discount_percent, flash_price, quantity_committed)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, seller.id, shop.shopName, product.id, product.title, image, input.slotName, product.price,
      input.discountPercent, flashSalePrice(product.price, input.discountPercent), input.quantityCommitted]);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new AppError(409, 'FLASH_SALE_PENDING', 'Sản phẩm này đã có đăng ký flash sale đang chờ duyệt.');
    }
    throw error;
  }
  return (await listFlashSales(db, { id }))[0];
}

async function lockFlashSale(client: Queryable, id: string) {
  const { rows: [row] } = await client.query<FlashSaleRow>(
    `SELECT * FROM promotions.flash_sale_requests WHERE id = $1 FOR UPDATE`, [id]);
  if (!row) throw notFound('đăng ký flash sale');
  return row;
}

const decided = () => new AppError(409, 'FLASH_SALE_DECIDED', 'Đăng ký flash sale này đã được xử lý.');

/**
 * Duyệt flash sale: sản phẩm chạy giá flash sale với số suất đã cam kết.
 * Flash sale cũ đang chạy của cùng sản phẩm (nếu có) kết thúc và được thay bằng flash sale mới.
 */
export async function approveFlashSale(db: Db, admin: UserDto, id: string) {
  await withTransaction(db, async client => {
    const request = await lockFlashSale(client, id);
    if (request.status !== 'PENDING') throw decided();
    const product = await catalog.lockProduct(client, request.product_id);
    if (!product || product.deleted_at) throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'Sản phẩm đã bị xóa.');
    // Giá đã đổi sau khi đăng ký: tính lại giá flash sale theo giá hiện tại để vẫn đúng % đã đăng ký.
    const price = flashSalePrice(product.price, request.discount_percent);
    await client.query(`
      UPDATE promotions.flash_sale_requests SET status = 'ENDED' WHERE product_id = $1 AND status = 'APPROVED'`,
    [request.product_id]);
    await client.query(`
      UPDATE promotions.flash_sale_requests
      SET status = 'APPROVED', original_price = $2, flash_price = $3, decided_at = now(), decided_by = $4 WHERE id = $1`,
    [id, product.price, price, admin.id]);
    await catalog.startFlashSale(client, request.product_id, {
      price, slot: request.slot_name, quota: request.quantity_committed,
    });
  });
  return (await listFlashSales(db, { id }))[0];
}

export async function rejectFlashSale(db: Db, admin: UserDto, id: string, reason?: string) {
  await withTransaction(db, async client => {
    const request = await lockFlashSale(client, id);
    if (request.status !== 'PENDING') throw decided();
    await client.query(`
      UPDATE promotions.flash_sale_requests
      SET status = 'REJECTED', reject_reason = $2, decided_at = now(), decided_by = $3 WHERE id = $1`,
    [id, reason || null, admin.id]);
  });
  return (await listFlashSales(db, { id }))[0];
}

/** Quản trị viên dừng flash sale đang chạy; sản phẩm về giá thường. */
export async function endFlashSale(db: Db, admin: UserDto, id: string) {
  await withTransaction(db, async client => {
    const request = await lockFlashSale(client, id);
    if (request.status !== 'APPROVED') throw new AppError(409, 'FLASH_SALE_NOT_RUNNING', 'Flash sale này không còn chạy.');
    await catalog.lockProduct(client, request.product_id);
    await client.query(`
      UPDATE promotions.flash_sale_requests SET status = 'ENDED', decided_by = $2 WHERE id = $1`, [id, admin.id]);
    await catalog.endFlashSale(client, request.product_id);
  });
  return (await listFlashSales(db, { id }))[0];
}

/** Ghi nhận suất flash sale đã bán (trong transaction đặt hàng, sau catalog.consumeFlashSaleQuota). */
export async function recordFlashSaleSold(client: Queryable, productId: string, quantity: number, ended: boolean) {
  await client.query(`
    UPDATE promotions.flash_sale_requests
    SET sold_count = sold_count + $2, status = CASE WHEN $3 THEN 'ENDED' ELSE status END
    WHERE product_id = $1 AND status = 'APPROVED'`, [productId, quantity, ended]);
}

// ---------- Đẩy top ----------

type BoostRow = {
  product_id: string; seller_id: string; budget_daily: number; status: BoostDto['status']; started_at: Date; updated_at: Date;
};

export async function listBoosts(db: Queryable, sellerId?: string): Promise<BoostDto[]> {
  const { rows } = await db.query<BoostRow>(`
    SELECT * FROM promotions.boosts WHERE ($1::text IS NULL OR seller_id = $1) ORDER BY updated_at DESC`,
  [sellerId ?? null]);
  const products = await Promise.all(rows.map(row => catalog.findProduct(db, row.product_id)));
  return rows.flatMap((row, index) => {
    const product = products[index];
    if (!product || product.deleted_at) return [];
    return [{
      productId: row.product_id,
      sellerId: row.seller_id,
      shopName: product.shop_name,
      productTitle: product.title,
      productImage: typeof product.data.image === 'string' ? product.data.image : null,
      budgetDaily: row.budget_daily,
      status: row.status,
      startedAt: row.started_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    }];
  });
}

type BoostInput = z.output<typeof boostInputSchema>;

/** Tạo hoặc đổi chiến dịch đẩy top của một sản phẩm; sản phẩm được gắn nhãn tài trợ khi chiến dịch chạy. */
export async function saveBoost(db: Db, seller: UserDto, productId: string, input: BoostInput) {
  await requireShop(db, seller);
  await withTransaction(db, async client => {
    const product = await catalog.lockProduct(client, productId);
    if (!product || product.deleted_at || product.seller_id !== seller.id) throw notFound('sản phẩm');
    await client.query(`
      INSERT INTO promotions.boosts (product_id, seller_id, budget_daily, status) VALUES ($1, $2, $3, $4)
      ON CONFLICT (product_id) DO UPDATE SET budget_daily = excluded.budget_daily, status = excluded.status, updated_at = now()`,
    [productId, seller.id, input.budgetDaily, input.status]);
    await catalog.setSponsored(client, productId, input.status === 'ACTIVE');
  });
  return (await listBoosts(db, seller.id)).find(boost => boost.productId === productId)!;
}
