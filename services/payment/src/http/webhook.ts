import { z } from 'zod';
import type { Db } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import { dataSignature, verifyDataSignature } from '../clients/payos.ts';
import type { Provider } from '../clients/provider.ts';
import { recordTransaction, type RecordResult } from '../data/repository.ts';

/** Webhook payOS: { code, desc, success, data: { orderCode, amount, description, reference, transactionDateTime... }, signature }. */
const webhookSchema = z.object({
  code: z.string(),
  desc: z.string().optional(),
  success: z.boolean().optional(),
  data: z.record(z.string(), z.unknown()),
  signature: z.string().regex(/^[0-9a-f]{64}$/i),
});

const dataSchema = z.object({
  orderCode: z.coerce.number().int().nonnegative(),
  amount: z.coerce.number().int().positive(),
  description: z.string().default(''),
  reference: z.string().min(1),
  transactionDateTime: z.string().optional(),
  code: z.string().optional(),
});

/** payOS ghi thời điểm giao dịch theo giờ Việt Nam: "2023-02-04 18:25:00". */
export function parseVietnamTime(value: string | undefined, fallback: Date) {
  const match = value && /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(value);
  return match ? new Date(`${match[1]}T${match[2]}+07:00`) : fallback;
}

/**
 * Xử lý webhook đã nhận: kiểm chữ ký bằng checksum key (sai thì 400, không ghi gì), rồi ghi giao dịch (idempotent).
 * Giao dịch báo lỗi (code khác "00") chỉ được xác nhận đã nhận, không ghi.
 */
export async function handleWebhook(db: Db, provider: Provider, body: unknown, now = new Date()): Promise<RecordResult | null> {
  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success || !verifyDataSignature(parsed.data.data, parsed.data.signature, provider.checksumKey)) {
    throw new AppError(400, 'INVALID_SIGNATURE', 'Chữ ký webhook không hợp lệ.');
  }
  const { code, success, data } = parsed.data;
  if (code !== '00' || success === false || (data.code !== undefined && data.code !== '00')) return null;
  const fields = dataSchema.parse(data);
  return recordTransaction(db, {
    provider: provider.name,
    reference: fields.reference,
    orderCode: fields.orderCode || null,
    amount: fields.amount,
    description: fields.description,
    occurredAt: parseVietnamTime(fields.transactionDateTime, now),
    raw: data,
  });
}

/** Webhook giả lập (sandbox, test): dữ liệu như payOS gửi, ký bằng checksum key. */
export function signedWebhook(checksumKey: string, data: {
  orderCode: number; amount: number; description: string; reference: string; transactionDateTime: string;
}) {
  const full = {
    ...data, accountNumber: '0988888888', currency: 'VND', paymentLinkId: 'sandbox', code: '00', desc: 'success',
    counterAccountBankId: '970422', counterAccountBankName: 'MB Bank', counterAccountName: 'NGUOI MUA', counterAccountNumber: '0912345678',
    virtualAccountName: '', virtualAccountNumber: '',
  };
  return { code: '00', desc: 'success', success: true, data: full, signature: dataSignature(full, checksumKey) };
}

/** Giờ Việt Nam dạng payOS cho một thời điểm. */
export function vietnamTime(date: Date) {
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}
