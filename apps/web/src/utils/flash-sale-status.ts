import type { FlashSaleStatus } from '@nextshop/contracts';

/** Nhãn và màu của đăng ký flash sale, dùng chung cho người bán và quản trị viên. */
export const FLASH_SALE_STATUS: Record<FlashSaleStatus, { label: string; className: string }> = {
  PENDING: { label: 'Chờ duyệt', className: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: 'Đang chạy', className: 'bg-emerald-100 text-emerald-800' },
  REJECTED: { label: 'Bị từ chối', className: 'bg-rose-100 text-rose-800' },
  ENDED: { label: 'Đã kết thúc', className: 'bg-slate-100 text-slate-600' },
};
