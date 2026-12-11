import { randomUUID } from 'node:crypto';
import type { AddressDto, UserDto, UserRole } from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError, notFound } from '@nextshop/platform/http';

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  phone: string | null;
};

const USER_COLUMNS = `u.id, e.email, u.display_name, u.role, u.phone`;
const PRIMARY_EMAIL_JOIN = `JOIN identity.user_emails e ON e.user_id = u.id AND e.is_primary`;

const toUser = (row: UserRow): UserDto => ({
  id: row.id,
  email: row.email,
  name: row.display_name,
  role: row.role,
  phone: row.phone,
});

export async function findUserById(db: Queryable, id: string): Promise<UserDto | null> {
  const { rows } = await db.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM identity.users u ${PRIMARY_EMAIL_JOIN} WHERE u.id = $1`, [id]);
  return rows[0] ? toUser(rows[0]) : null;
}

/** Tìm theo bất kỳ email nào của tài khoản, kèm hash mật khẩu để xác thực. */
export async function findCredentialsByEmail(db: Queryable, email: string) {
  const { rows } = await db.query<{ id: string; password_hash: string }>(`
    SELECT u.id, u.password_hash
    FROM identity.user_emails le JOIN identity.users u ON u.id = le.user_id
    WHERE le.email = $1`, [email]);
  return rows[0] ?? null;
}

export const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'Email này đã được đăng ký.');

export async function createUser(db: Db, input: {
  id?: string;
  email: string;
  name: string;
  passwordHash: string;
  role?: UserRole;
  phone?: string | null;
}): Promise<UserDto> {
  const id = input.id ?? `usr-${randomUUID()}`;
  try {
    await withTransaction(db, async client => {
      await client.query(
        `INSERT INTO identity.users (id, display_name, password_hash, role, phone) VALUES ($1, $2, $3, $4, $5)`,
        [id, input.name, input.passwordHash, input.role ?? 'CUSTOMER', input.phone ?? null]);
      await client.query(
        `INSERT INTO identity.user_emails (email, user_id, is_primary) VALUES ($1, $2, true)`, [input.email, id]);
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw emailTaken();
    throw error;
  }
  return (await findUserById(db, id))!;
}

/**
 * Đổi email chính từ `from` sang `to`; email cũ bị gỡ khỏi tài khoản nên không đăng nhập hay đặt lại mật khẩu được nữa.
 * Trả về false nếu `from` không còn là email chính (đã đổi sang email khác từ trước).
 */
export async function changePrimaryEmail(db: Db, { userId, from, to }: { userId: string; from: string; to: string }) {
  return withTransaction(db, async client => {
    const removed = await client.query(
      `DELETE FROM identity.user_emails WHERE user_id = $1 AND email = $2 AND is_primary`, [userId, from]);
    if (!removed.rowCount) return false;
    // Email mới có thể đã là email phụ của chính tài khoản này; là của tài khoản khác thì từ chối.
    const added = await client.query(`
      INSERT INTO identity.user_emails (email, user_id, is_primary) VALUES ($2, $1, true)
      ON CONFLICT (email) DO UPDATE SET is_primary = true WHERE user_emails.user_id = excluded.user_id`, [userId, to]);
    if (!added.rowCount) throw emailTaken();
    return true;
  });
}

export async function updateProfile(db: Queryable, id: string, patch: { name?: string; phone?: string | null }) {
  await db.query(`
    UPDATE identity.users SET
      display_name = COALESCE($2, display_name),
      phone = CASE WHEN $3::boolean THEN $4 ELSE phone END,
      updated_at = now()
    WHERE id = $1`, [id, patch.name ?? null, patch.phone !== undefined, patch.phone ?? null]);
  return findUserById(db, id);
}

/** Đổi vai trò (vd. cấp quyền SELLER khi duyệt shop). Phiên đang mở nhận vai trò mới ở request kế tiếp. */
export async function setUserRole(db: Queryable, id: string, role: UserRole) {
  const { rowCount } = await db.query(
    `UPDATE identity.users SET role = $2, updated_at = now() WHERE id = $1`, [id, role]);
  if (!rowCount) throw notFound('tài khoản');
}

export async function findUsersByIds(db: Queryable, ids: string[]): Promise<Map<string, UserDto>> {
  if (!ids.length) return new Map();
  const { rows } = await db.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM identity.users u ${PRIMARY_EMAIL_JOIN} WHERE u.id = ANY($1)`, [[...new Set(ids)]]);
  return new Map(rows.map(row => [row.id, toUser(row)]));
}

// ---------- Sổ địa chỉ ----------

type AddressRow = {
  id: string;
  receiver_name: string;
  phone: string;
  address_line: string;
  ward: string;
  district: string;
  city: string;
  label: AddressDto['label'];
  is_default: boolean;
};

const toAddress = (row: AddressRow): AddressDto => ({
  id: row.id,
  receiverName: row.receiver_name,
  phone: row.phone,
  addressLine: row.address_line,
  ward: row.ward,
  district: row.district,
  city: row.city,
  label: row.label,
  isDefault: row.is_default,
});

export type AddressFields = Omit<AddressDto, 'id'>;

export async function listAddresses(db: Queryable, userId: string): Promise<AddressDto[]> {
  const { rows } = await db.query<AddressRow>(`
    SELECT * FROM identity.shipping_addresses WHERE user_id = $1
    ORDER BY is_default DESC, created_at, id`, [userId]);
  return rows.map(toAddress);
}

// Khóa sổ địa chỉ của user trong transaction để hai request song song không cùng đặt mặc định.
async function lockUserAddresses(client: Queryable, userId: string) {
  await client.query(`SELECT id FROM identity.users WHERE id = $1 FOR UPDATE`, [userId]);
}

async function clearDefault(client: Queryable, userId: string) {
  await client.query(`UPDATE identity.shipping_addresses SET is_default = false WHERE user_id = $1 AND is_default`, [userId]);
}

/** Đảm bảo user có địa chỉ thì luôn có đúng một địa chỉ mặc định. */
async function ensureDefault(client: Queryable, userId: string) {
  await client.query(`
    UPDATE identity.shipping_addresses SET is_default = true
    WHERE id = (SELECT id FROM identity.shipping_addresses WHERE user_id = $1 ORDER BY created_at, id LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM identity.shipping_addresses WHERE user_id = $1 AND is_default)`, [userId]);
}

export async function createAddress(db: Db, userId: string, input: AddressFields, id = `addr-${randomUUID()}`) {
  await withTransaction(db, async client => {
    await lockUserAddresses(client, userId);
    if (input.isDefault) await clearDefault(client, userId);
    await client.query(`
      INSERT INTO identity.shipping_addresses
        (id, user_id, receiver_name, phone, address_line, ward, district, city, label, is_default)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, userId, input.receiverName, input.phone, input.addressLine, input.ward, input.district, input.city,
      input.label, input.isDefault]);
    await ensureDefault(client, userId);
  });
  return listAddresses(db, userId);
}

export async function updateAddress(db: Db, userId: string, id: string, input: AddressFields) {
  await withTransaction(db, async client => {
    await lockUserAddresses(client, userId);
    if (input.isDefault) await clearDefault(client, userId);
    const result = await client.query(`
      UPDATE identity.shipping_addresses SET
        receiver_name = $3, phone = $4, address_line = $5, ward = $6, district = $7, city = $8,
        label = $9, is_default = $10
      WHERE id = $1 AND user_id = $2`,
    [id, userId, input.receiverName, input.phone, input.addressLine, input.ward, input.district, input.city,
      input.label, input.isDefault]);
    if (!result.rowCount) throw notFound('địa chỉ');
    await ensureDefault(client, userId);
  });
  return listAddresses(db, userId);
}

export async function setDefaultAddress(db: Db, userId: string, id: string) {
  await withTransaction(db, async client => {
    await lockUserAddresses(client, userId);
    const { rowCount } = await client.query(
      `SELECT 1 FROM identity.shipping_addresses WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (!rowCount) throw notFound('địa chỉ');
    await clearDefault(client, userId);
    await client.query(`UPDATE identity.shipping_addresses SET is_default = true WHERE id = $1`, [id]);
  });
  return listAddresses(db, userId);
}

export async function deleteAddress(db: Db, userId: string, id: string) {
  await withTransaction(db, async client => {
    await lockUserAddresses(client, userId);
    const result = await client.query(
      `DELETE FROM identity.shipping_addresses WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (!result.rowCount) throw notFound('địa chỉ');
    await ensureDefault(client, userId);
  });
  return listAddresses(db, userId);
}

export async function findPasswordHash(db: Queryable, userId: string): Promise<string | null> {
  const { rows } = await db.query<{ password_hash: string }>(`SELECT password_hash FROM identity.users WHERE id = $1`, [userId]);
  return rows[0]?.password_hash ?? null;
}

/** Đặt mật khẩu mới (đã băm). Tài khoản tạo qua Google chưa có mật khẩu cũng đặt được, từ đó đăng nhập được bằng email. */
export async function setPasswordHash(db: Queryable, userId: string, passwordHash: string) {
  const result = await db.query(`UPDATE identity.users SET password_hash = $2, updated_at = now() WHERE id = $1`, [userId, passwordHash]);
  return (result.rowCount ?? 0) > 0;
}

/** password_hash của tài khoản tạo qua Google: không phải định dạng scrypt nên không mật khẩu nào khớp. */
export const NO_PASSWORD = '!no-password';

/**
 * Tài khoản cho một định danh Google đã xác minh email (và OTP gửi tới email đó):
 * đã liên kết thì dùng lại; email đã có tài khoản thì liên kết vào tài khoản đó; chưa có thì tạo người mua mới.
 */
export async function findOrCreateGoogleUser(db: Db, profile: { subject: string; email: string; name: string }) {
  const linked = await db.query<{ user_id: string }>(
    `SELECT user_id FROM identity.oauth_accounts WHERE provider = 'google' AND subject = $1`, [profile.subject]);
  if (linked.rows[0]) return (await findUserById(db, linked.rows[0].user_id))!;

  const userId = await withTransaction(db, async client => {
    const existing = await client.query<{ user_id: string }>(
      `SELECT user_id FROM identity.user_emails WHERE email = $1`, [profile.email]);
    let id = existing.rows[0]?.user_id;
    if (!id) {
      id = `usr-${randomUUID()}`;
      await client.query(
        `INSERT INTO identity.users (id, display_name, password_hash, role) VALUES ($1, $2, $3, 'CUSTOMER')`,
        [id, profile.name, NO_PASSWORD]);
      await client.query(
        `INSERT INTO identity.user_emails (email, user_id, is_primary) VALUES ($1, $2, true)`, [profile.email, id]);
    }
    await client.query(`
      INSERT INTO identity.oauth_accounts (provider, subject, user_id, email) VALUES ('google', $1, $2, $3)
      ON CONFLICT (provider, subject) DO NOTHING`, [profile.subject, id, profile.email]);
    return id;
  });
  return (await findUserById(db, userId))!;
}
