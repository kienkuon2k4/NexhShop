import { z } from 'zod';

// ---------- Thanh toán chuyển khoản VietQR (service payment) ----------
// ordering: đơn VietQR chờ thanh toán → payment.requested → payment tạo mã VietQR (payOS) cho cả lần đặt hàng
// → ngân hàng báo có (webhook) → payment.succeeded → ordering chuyển đơn sang chờ shop xác nhận.

/** Lần đặt hàng VietQR cần thu tiền (tổng các đơn của mọi shop), trước hạn `dueAt`. */
export const PAYMENT_REQUESTED = 'payment.requested';
export const paymentRequestedPayloadSchema = z.object({
  checkoutId: z.uuid(),
  buyerId: z.string().min(1),
  amount: z.number().int().positive(),
  dueAt: z.iso.datetime({ offset: true }),
  orderNumbers: z.array(z.string().min(1)).min(1),
});
export type PaymentRequestedPayload = z.infer<typeof paymentRequestedPayloadSchema>;

/** Đã nhận đủ tiền cho lần đặt hàng (một lần cho mỗi lần đặt hàng). */
export const PAYMENT_SUCCEEDED = 'payment.succeeded';
export const paymentSucceededPayloadSchema = z.object({
  checkoutId: z.uuid(),
  amount: z.number().int().positive(),
  provider: z.string().min(1),
  reference: z.string().min(1),
  paidAt: z.iso.datetime({ offset: true }),
});
export type PaymentSucceededPayload = z.infer<typeof paymentSucceededPayloadSchema>;

/** Tiền về nhưng đơn đã hủy (vd. quá hạn đúng lúc người mua chuyển khoản): cần hoàn tiền thủ công. */
export const PAYMENT_REFUND_REQUIRED = 'payment.refund_required';
export const paymentRefundRequiredPayloadSchema = z.object({
  checkoutId: z.uuid(),
  reason: z.string().min(1),
});
export type PaymentRefundRequiredPayload = z.infer<typeof paymentRefundRequiredPayloadSchema>;

/**
 * Cần hoàn `amount` cho người mua: đơn đã thanh toán trước bị hủy, hoặc yêu cầu trả hàng (`returnId`) được duyệt.
 * Một lần cho mỗi đơn bị hủy hoặc mỗi yêu cầu trả hàng.
 */
export const ORDER_REFUND_REQUIRED = 'order.refund_required';
export const orderRefundRequiredPayloadSchema = z.object({
  orderId: z.string().min(1).max(90),
  returnId: z.string().min(1).max(90).optional(),
  checkoutId: z.uuid(),
  orderNumber: z.string().min(1),
  buyerId: z.string().min(1),
  paymentMethod: z.string().min(1),
  amount: z.number().int().positive(),
  reason: z.string().min(1),
});
export type OrderRefundRequiredPayload = z.infer<typeof orderRefundRequiredPayloadSchema>;

/** Đã hoàn tiền (tự động, hoặc quản trị viên hoàn tay) cho đơn bị hủy, hoặc cho yêu cầu trả hàng `returnId`. */
export const ORDER_REFUNDED = 'payment.order_refunded';
export const orderRefundedPayloadSchema = z.object({
  orderId: z.string().min(1),
  returnId: z.string().min(1).optional(),
  refundedAt: z.iso.datetime({ offset: true }),
});
export type OrderRefundedPayload = z.infer<typeof orderRefundedPayloadSchema>;

/** Chưa hoàn được tiền vì chưa biết tài khoản ngân hàng của người mua (vd. đơn trả tiền mặt). */
export const REFUND_ACCOUNT_NEEDED = 'payment.refund_account_needed';
export const refundAccountNeededPayloadSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  buyerId: z.string().min(1),
  amount: z.number().int().positive(),
});
export type RefundAccountNeededPayload = z.infer<typeof refundAccountNeededPayloadSchema>;

// ---------- Tài khoản ngân hàng nhận tiền hoàn ----------

/** Ngân hàng nhận chuyển khoản nhanh 24/7, theo mã BIN của NAPAS. */
export const BANKS: readonly { bin: string; name: string }[] = [
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970422', name: 'MB Bank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970416', name: 'ACB' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970437', name: 'HDBank' },
  { bin: '970441', name: 'VIB' },
  { bin: '970443', name: 'SHB' },
  { bin: '970431', name: 'Eximbank' },
  { bin: '970426', name: 'MSB' },
  { bin: '970448', name: 'OCB' },
  { bin: '970440', name: 'SeABank' },
  { bin: '970449', name: 'LPBank' },
  { bin: '970428', name: 'Nam A Bank' },
  { bin: '970425', name: 'ABBANK' },
  { bin: '970419', name: 'NCB' },
  { bin: '970412', name: 'PVcomBank' },
  { bin: '970409', name: 'Bac A Bank' },
  { bin: '970452', name: 'KienlongBank' },
];
export const bankName = (bin: string) => BANKS.find(bank => bank.bin === bin)?.name ?? `Ngân hàng ${bin}`;

/** Tên chủ tài khoản như ngân hàng ghi: in hoa, không dấu. */
export const bankAccountName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D')
  .toUpperCase().replace(/\s+/g, ' ').trim();

export const refundAccountSchema = z.object({
  bankBin: z.string().refine(bin => BANKS.some(bank => bank.bin === bin), 'Hãy chọn ngân hàng.'),
  accountNumber: z.string().transform(value => value.replace(/[\s.-]/g, '').toUpperCase())
    .pipe(z.string().regex(/^[0-9A-Z]{6,19}$/, 'Số tài khoản gồm 6 đến 19 chữ số.')),
  accountName: z.string().max(100).transform(bankAccountName)
    .pipe(z.string().regex(/^[A-Z][A-Z ]{1,49}$/, 'Nhập tên chủ tài khoản như trên thẻ ngân hàng.')),
});
export type RefundAccount = z.infer<typeof refundAccountSchema>;

/** Tài khoản nhận hoàn của người mua (số tài khoản chỉ hiện 4 số cuối) và các khoản đang chờ tài khoản này. */
export type RefundAccountDto = {
  account: { bankName: string; accountNumber: string; accountName: string } | null;
  waiting: { orderNumber: string; amount: number }[];
};

export type RefundState = 'QUEUED' | 'SENDING' | 'NEEDS_ACCOUNT' | 'MANUAL' | 'DONE';

/** Khoản đã hoàn cho người mua (quản trị viên xem lại). */
export type RefundDto = {
  id: string;
  orderNumber: string;
  amount: number;
  /** Hệ thống tự hoàn; false: quản trị viên hoàn tay. */
  automatic: boolean;
  /** Mã giao dịch ở cổng thanh toán (tự hoàn). */
  reference: string | null;
  refundedAt: string;
};

export type PaymentStatus = 'PENDING' | 'PAID' | 'EXPIRED' | 'REFUND_REQUIRED';

/** Thông tin chuyển khoản người mua thấy. */
export type PaymentDto = {
  checkoutId: string;
  status: PaymentStatus;
  amount: number;
  amountPaid: number;
  /** Nội dung chuyển khoản bắt buộc (để đối soát tự động). */
  description: string;
  bankBin: string;
  accountNumber: string;
  accountName: string;
  /** Trang thanh toán của cổng (payOS), nếu có. */
  checkoutUrl: string | null;
  /** Ảnh mã QR (SVG) qua gateway. */
  qrImageUrl: string;
  /** Môi trường thử: có nút giả lập chuyển khoản. */
  sandbox: boolean;
  dueAt: string;
  paidAt: string | null;
};

/** Giao dịch ngân hàng cần quản trị viên xem (đối soát). */
export type PaymentIssueDto = {
  id: string;
  kind: 'UNMATCHED' | 'UNDERPAID' | 'OVERPAID' | 'LATE' | 'REFUND_REQUIRED';
  checkoutId: string | null;
  amount: number;
  reference: string | null;
  description: string;
  occurredAt: string;
  /** Có khi đây là khoản hoàn cho một đơn hoặc một yêu cầu trả hàng. */
  refund?: {
    state: RefundState;
    account: { bankName: string; accountNumber: string; accountName: string } | null;
    error: string | null;
  };
};

// ---------- Quyết toán cho shop (sổ cái trong service payment) ----------
// Đơn giao thành công: + tiền người mua trả, − phí sàn. Trả hàng: − tiền hoàn, + phí sàn phần hoàn.
// Mỗi khoản chỉ rút được sau thời gian giữ (đề phòng trả hàng); quản trị viên lập lệnh chi rồi chuyển khoản cho shop.

export type LedgerKind = 'SALE' | 'COMMISSION' | 'REFUND' | 'COMMISSION_REFUND';

export type LedgerEntryDto = {
  id: string;
  kind: LedgerKind;
  orderId: string;
  orderNumber: string;
  amount: number;
  paymentMethod: string;
  availableAt: string;
  payoutId: string | null;
  createdAt: string;
};

export type PayoutStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export type PayoutDto = {
  id: string;
  sellerId: string;
  shopName: string;
  amount: number;
  status: PayoutStatus;
  bankReference: string | null;
  createdAt: string;
  paidAt: string | null;
};

/** Số dư của shop: chưa đến hạn rút, rút được, đang trong lệnh chi, đã chi. */
export type SellerBalanceDto = {
  sellerId: string;
  shopName: string;
  pending: number;
  available: number;
  inPayout: number;
  paidOut: number;
};

export const createPayoutSchema = z.object({ sellerId: z.string().min(1).max(100) });
export const markPayoutPaidSchema = z.object({
  bankReference: z.string().trim().min(3, 'Nhập mã giao dịch chuyển khoản cho shop.').max(100),
});
