import type { UserDto } from '@nextshop/contracts';
import type { Queryable } from '../../data/db.ts';

/** Tỉ lệ phí sàn hiện hành (%), áp cho đơn đặt từ bây giờ. */
export async function getCommissionRate(db: Queryable): Promise<number> {
  const { rows } = await db.query<{ commission_rate: string }>(`SELECT commission_rate FROM finance.settings`);
  return Number(rows[0].commission_rate);
}

export async function setCommissionRate(db: Queryable, admin: UserDto, rate: number) {
  await db.query(`UPDATE finance.settings SET commission_rate = $1, updated_at = now(), updated_by = $2`, [rate, admin.id]);
  return getCommissionRate(db);
}
