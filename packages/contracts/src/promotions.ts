import { z } from 'zod';
import { voucherTypeSchema } from './ordering.ts';

const vnd = (label: string, max = 1_000_000_000) =>
  z.number({ message: `${label} phải là số.` }).int(`${label} phải là số nguyên.`).max(max, `${label} quá lớn.`);

// ---------- Voucher của shop ----------

export const shopVoucherInputSchema = z.object({
  code: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9]{4,20}$/, 'Mã voucher gồm 4-20 chữ cái hoặc chữ số, không dấu, không khoảng trắng.'),
  title: z.string().trim().min(3, 'Tên chương trình tối thiểu 3 ký tự.').max(100),
  discountType: voucherTypeSchema,
  discountValue: vnd('Mức giảm').positive('Mức giảm phải lớn hơn 0.'),
  minOrderValue: vnd('Đơn tối thiểu').min(0, 'Đơn tối thiểu không được âm.').default(0),
  /** Chỉ dùng cho voucher giảm %: số tiền giảm tối đa. */
  maxDiscountAmount: vnd('Giảm tối đa').positive().optional(),
  usageLimit: z.number().int().min(1, 'Số lượt dùng tối thiểu là 1.').max(100_000).default(100),
  startsAt: z.iso.datetime({ offset: true }).optional(),
  endsAt: z.iso.datetime({ offset: true }).optional(),
}).refine(v => v.discountType !== 'PERCENT' || v.discountValue <= 90,
  { message: 'Voucher giảm % chỉ được giảm tối đa 90%.', path: ['discountValue'] })
  .refine(v => !v.startsAt || !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt),
    { message: 'Ngày kết thúc phải sau ngày bắt đầu.', path: ['endsAt'] });
export type ShopVoucherInput = z.input<typeof shopVoucherInputSchema>;

export const voucherStatusRequestSchema = z.object({ status: z.enum(['ACTIVE', 'PAUSED']) });

/** Thời hạn mặc định của voucher shop khi không nêu ngày kết thúc. */
export const DEFAULT_VOUCHER_DAYS = 60;

// ---------- Flash sale ----------

export const FLASH_SALE_SLOTS = [
  '⚡ Flash Sale Giờ Vàng 12:00 - 14:00 (Hôm nay)',
  '🌙 Đêm Hội Mua Sắm 20:00 - 23:59 (Tối nay)',
  '🚀 Siêu Tiệc Cuối Tuần Thứ 7 & CN',
] as const;

export const flashSaleRequestInputSchema = z.object({
  productId: z.string().min(1).max(100),
  slotName: z.enum(FLASH_SALE_SLOTS, { message: 'Khung giờ flash sale không hợp lệ.' }),
  discountPercent: z.number().int().min(5, 'Mức giảm flash sale tối thiểu 5%.').max(90, 'Mức giảm flash sale tối đa 90%.'),
  quantityCommitted: z.number().int().min(1, 'Số lượng cam kết phải lớn hơn 0.').max(100_000),
});

export const rejectFlashSaleSchema = z.object({ reason: z.string().trim().max(300).optional() });

export type FlashSaleStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ENDED';

export type FlashSaleRequestDto = {
  id: string;
  sellerId: string;
  shopName: string;
  productId: string;
  productTitle: string;
  productImage: string | null;
  slotName: string;
  originalPrice: number;
  discountPercent: number;
  flashPrice: number;
  quantityCommitted: number;
  /** Số suất đã bán (chỉ có khi đang chạy hoặc đã kết thúc). */
  soldCount: number;
  status: FlashSaleStatus;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
};

/** Giá flash sale tính từ giá gốc và % giảm (làm tròn đến đồng). */
export const flashSalePrice = (price: number, discountPercent: number) =>
  Math.max(1, Math.round(price * (1 - discountPercent / 100)));

// ---------- Đẩy top (quảng cáo tài trợ) ----------

export const boostInputSchema = z.object({
  budgetDaily: z.number().int().min(10_000, 'Ngân sách tối thiểu 10.000₫/ngày.').max(10_000_000),
  status: z.enum(['ACTIVE', 'PAUSED']).default('ACTIVE'),
});

export type BoostDto = {
  productId: string;
  sellerId: string;
  shopName: string;
  productTitle: string;
  productImage: string | null;
  budgetDaily: number;
  status: 'ACTIVE' | 'PAUSED';
  startedAt: string;
  updatedAt: string;
};

// ---------- Phí sàn ----------

export const DEFAULT_COMMISSION_RATE = 8;

export const commissionRateRequestSchema = z.object({
  rate: z.number().min(0, 'Phí sàn không được âm.').max(50, 'Phí sàn tối đa 50%.')
    .refine(rate => Math.abs(rate * 10 - Math.round(rate * 10)) < 1e-9, 'Phí sàn lấy tối đa 1 chữ số thập phân.'),
});

/** Phí sàn của một đơn: tỉ lệ (%) nhân tiền hàng, làm tròn đến đồng. */
export const commissionFee = (subtotal: number, ratePercent: number) => Math.round((subtotal * ratePercent) / 100);
