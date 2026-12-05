import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type {
  ShopApplicationDto,
  ShopCategory,
  ShopDto,
  UserDto,
  shopApplicationInputSchema,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '../../db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import { findUsersByIds, setUserRole } from '../identity/repository.ts';

type ShopRow = {
  seller_id: string;
  shop_name: string;
  description: string | null;
  category: ShopCategory;
  pickup_address: string | null;
  phone: string | null;
  open_time: string;
  close_time: string;
  rating: string;
  is_mall: boolean;
  joined_at: Date;
};

type ApplicationRow = {
  id: string;
  user_id: string;
  shop_name: string;
  description: string;
  category: ShopCategory;
  phone: string;
  tax_or_id: string;
  address: string;
  open_time: string;
  close_time: string;
  status: ShopApplicationDto['status'];
  reject_reason: string | null;
  created_at: Date;
  decided_at: Date | null;
};

const toShop = (row: ShopRow): ShopDto => ({
  sellerId: row.seller_id,
  shopName: row.shop_name,
  description: row.description,
  category: row.category,
  pickupAddress: row.pickup_address,
  phone: row.phone,
  openTime: row.open_time,
  closeTime: row.close_time,
  rating: Number(row.rating),
  isMall: row.is_mall,
  joinedAt: row.joined_at.toISOString(),
});

/** Ghép thông tin người nộp (module identity) vào hồ sơ. */
async function withApplicants(db: Queryable, rows: ApplicationRow[]): Promise<ShopApplicationDto[]> {
  const users = await findUsersByIds(db, rows.map(row => row.user_id));
  return rows.map(row => ({
    id: row.id,
    userId: row.user_id,
    userEmail: users.get(row.user_id)?.email ?? '',
    userName: users.get(row.user_id)?.name ?? '',
    shopName: row.shop_name,
    description: row.description,
    category: row.category,
    phone: row.phone,
    taxOrId: row.tax_or_id,
    address: row.address,
    openTime: row.open_time,
    closeTime: row.close_time,
    status: row.status,
    rejectReason: row.reject_reason,
    createdAt: row.created_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
  }));
}

export async function findShop(db: Queryable, sellerId: string): Promise<ShopDto | null> {
  const { rows } = await db.query<ShopRow>(`SELECT * FROM shops.shops WHERE seller_id = $1`, [sellerId]);
  return rows[0] ? toShop(rows[0]) : null;
}

export async function listShops(db: Queryable): Promise<ShopDto[]> {
  const { rows } = await db.query<ShopRow>(`SELECT * FROM shops.shops ORDER BY joined_at, seller_id`);
  const owners = await findUsersByIds(db, rows.map(row => row.seller_id));
  return rows.map(row => {
    const owner = owners.get(row.seller_id);
    return { ...toShop(row), ...(owner ? { owner: { name: owner.name, email: owner.email } } : {}) };
  });
}

async function shopNameTaken(db: Queryable, shopName: string, exceptUserId?: string) {
  const { rowCount } = await db.query(`
    SELECT 1 FROM shops.shops WHERE lower(shop_name) = lower($1)
    UNION ALL
    SELECT 1 FROM shops.applications WHERE status = 'PENDING' AND lower(shop_name) = lower($1) AND user_id <> $2`,
  [shopName, exceptUserId ?? '']);
  return !!rowCount;
}

const nameTaken = () => new AppError(409, 'SHOP_NAME_TAKEN', 'Tên gian hàng đã được sử dụng. Vui lòng chọn tên khác.');

type ApplicationInput = z.output<typeof shopApplicationInputSchema>;

/** Người mua nộp hồ sơ mở gian hàng; mỗi người chỉ có một hồ sơ chờ duyệt. */
export async function submitApplication(db: Db, user: UserDto, input: ApplicationInput, id = `shopreq-${randomUUID()}`) {
  if (user.role !== 'CUSTOMER') {
    throw new AppError(409, 'ALREADY_SELLER', 'Tài khoản này đã là người bán hoặc quản trị viên.');
  }
  if (await shopNameTaken(db, input.shopName, user.id)) throw nameTaken();
  try {
    await db.query(`
      INSERT INTO shops.applications (id, user_id, shop_name, description, category, phone, tax_or_id, address,
        open_time, close_time)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, user.id, input.shopName, input.description, input.category, input.phone, input.taxOrId, input.address,
      input.openTime, input.closeTime]);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new AppError(409, 'APPLICATION_PENDING', 'Bạn đã có hồ sơ mở shop đang chờ duyệt.');
    }
    throw error;
  }
  return (await listApplications(db, { id }))[0];
}

export async function listApplications(db: Queryable, filter: { userId?: string; id?: string } = {}) {
  const { rows } = await db.query<ApplicationRow>(`
    SELECT * FROM shops.applications
    WHERE ($1::text IS NULL OR user_id = $1) AND ($2::text IS NULL OR id = $2)
    ORDER BY (status = 'PENDING') DESC, created_at DESC
    LIMIT 500`, [filter.userId ?? null, filter.id ?? null]);
  return withApplicants(db, rows);
}

/** Duyệt hồ sơ: tạo gian hàng và cấp quyền SELLER trong cùng một transaction. */
export async function approveApplication(db: Db, admin: UserDto, id: string) {
  await withTransaction(db, async client => {
    const { rows: [application] } = await client.query<ApplicationRow>(
      `SELECT * FROM shops.applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!application) throw notFound('hồ sơ mở shop');
    if (application.status !== 'PENDING') throw new AppError(409, 'APPLICATION_DECIDED', 'Hồ sơ này đã được xử lý.');
    const applicant = (await findUsersByIds(client, [application.user_id])).get(application.user_id);
    if (!applicant) throw notFound('tài khoản nộp hồ sơ');
    if (applicant.role !== 'CUSTOMER') {
      throw new AppError(409, 'ALREADY_SELLER', 'Tài khoản nộp hồ sơ đã là người bán hoặc quản trị viên.');
    }
    try {
      await client.query(`
        INSERT INTO shops.shops (seller_id, shop_name, description, category, pickup_address, phone, tax_or_id,
          open_time, close_time, application_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [application.user_id, application.shop_name, application.description, application.category, application.address,
        application.phone, application.tax_or_id, application.open_time, application.close_time, application.id]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw nameTaken();
      throw error;
    }
    await setUserRole(client, application.user_id, 'SELLER');
    await client.query(`
      UPDATE shops.applications SET status = 'APPROVED', decided_at = now(), decided_by = $2 WHERE id = $1`,
    [id, admin.id]);
  });
  return (await listApplications(db, { id }))[0];
}

export async function rejectApplication(db: Db, admin: UserDto, id: string, reason?: string) {
  const { rowCount } = await db.query(`
    UPDATE shops.applications SET status = 'REJECTED', reject_reason = $3, decided_at = now(), decided_by = $2
    WHERE id = $1 AND status = 'PENDING'`, [id, admin.id, reason || null]);
  if (!rowCount) {
    const exists = await db.query(`SELECT 1 FROM shops.applications WHERE id = $1`, [id]);
    if (!exists.rowCount) throw notFound('hồ sơ mở shop');
    throw new AppError(409, 'APPLICATION_DECIDED', 'Hồ sơ này đã được xử lý.');
  }
  return (await listApplications(db, { id }))[0];
}

/** Tạo gian hàng trực tiếp (dữ liệu demo, test). Không đổi vai trò người dùng. */
export async function createShop(db: Queryable, shop: {
  sellerId: string; shopName: string; category: ShopCategory; description?: string; phone?: string;
  rating?: number; isMall?: boolean; joinedAt?: string;
}) {
  await db.query(`
    INSERT INTO shops.shops (seller_id, shop_name, category, description, phone, rating, is_mall, joined_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()))
    ON CONFLICT (seller_id) DO NOTHING`,
  [shop.sellerId, shop.shopName, shop.category, shop.description ?? null, shop.phone ?? null, shop.rating ?? 5,
    shop.isMall ?? false, shop.joinedAt ?? null]);
}
