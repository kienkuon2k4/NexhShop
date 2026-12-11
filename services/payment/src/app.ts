import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import { createPayoutSchema, markPayoutPaidSchema, refundAccountSchema } from '@nextshop/contracts';
import { registerJwtAuthentication, remoteKeySet, requireRole, requireUser, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import { createServiceApp } from '@nextshop/platform/service';
import type { Config } from './config.ts';
import type { Provider } from './clients/provider.ts';
import * as refunds from './data/refunds.ts';
import * as repo from './data/repository.ts';
import * as settlement from './domain/settlement.ts';
import { handleWebhook, signedWebhook, vietnamTime } from './http/webhook.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  provider: Provider;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
};

const checkoutParams = z.object({ id: z.uuid() });
const sandboxPaySchema = z.object({ amount: z.number().int().positive().optional() }).default({});

/**
 * Service payment: thông tin chuyển khoản VietQR của lần đặt hàng, webhook ngân hàng báo có (payOS), đối soát.
 * Người dùng đến từ token nội bộ do gateway gắn; webhook là đường dẫn công khai, xác thực bằng chữ ký.
 */
export async function buildApp({ config, db, provider, keySet }: AppDeps) {
  const app = createServiceApp({ name: 'payment', env: config.env, logLevel: config.logLevel, bodyLimit: 64 * 1024 });
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down', provider: provider.name });
  });

  // Người mua xem thông tin chuyển khoản (404 khi chưa tạo xong: vài trăm ms sau khi đặt hàng, web hỏi lại).
  app.get('/payments/checkouts/:id', async request => {
    const { id } = checkoutParams.parse(request.params);
    return { payment: repo.toPaymentDto(await repo.intentForBuyer(db, requireUser(request), id), config.publicUrl) };
  });

  app.get('/payments/checkouts/:id/qr.svg', async (request, reply) => {
    const { id } = checkoutParams.parse(request.params);
    const intent = await repo.intentForBuyer(db, requireUser(request), id);
    const svg = await QRCode.toString(intent.qr_code, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    return reply.header('content-type', 'image/svg+xml').header('cache-control', 'private, max-age=3600').send(svg);
  });

  // Webhook payOS: luôn trả 200 khi chữ ký đúng (kể cả giao dịch không khớp) để cổng không gửi lại mãi.
  app.post('/payments/webhook/payos', async request => {
    const result = await handleWebhook(db, provider, request.body);
    if (result && !result.duplicate) request.log.info({ result }, 'Nhận giao dịch ngân hàng');
    return { success: true };
  });

  // Sandbox: người mua giả lập chuyển khoản (đi đúng đường webhook có chữ ký). Chỉ có khi dùng cổng sandbox.
  if (provider.name === 'sandbox') {
    app.post('/payments/sandbox/checkouts/:id/pay', async request => {
      const { id } = checkoutParams.parse(request.params);
      const { amount } = sandboxPaySchema.parse(request.body ?? {});
      const intent = await repo.intentForBuyer(db, requireUser(request), id);
      await handleWebhook(db, provider, signedWebhook(provider.checksumKey, {
        orderCode: Number(intent.order_code), amount: amount ?? Number(intent.amount) - Number(intent.amount_paid),
        description: `${intent.description} chuyen khoan`, reference: `SBX${randomUUID().slice(0, 13).replace('-', '')}`,
        transactionDateTime: vietnamTime(new Date()),
      }));
      return { payment: repo.toPaymentDto((await repo.findIntent(db, id))!, config.publicUrl) };
    });
  }

  // Tài khoản ngân hàng người mua nhận tiền hoàn.
  app.get('/payments/refund-account', async request => refunds.refundAccountOf(db, requireUser(request).id));
  app.put('/payments/refund-account', async request => {
    const { id } = requireUser(request);
    await refunds.saveRefundAccount(db, id, refundAccountSchema.parse(request.body), { refundsTo: provider.refundsTo, max: config.autoRefundMax });
    return refunds.refundAccountOf(db, id);
  });
  app.delete('/payments/refund-account', async request => {
    const { id } = requireUser(request);
    await refunds.deleteRefundAccount(db, id);
    return refunds.refundAccountOf(db, id);
  });

  // Đối soát cho quản trị viên.
  const admin = { preHandler: requireRole('ADMIN') };
  app.get('/admin/payments/issues', admin, async () => ({ issues: await repo.listIssues(db), refunded: await refunds.recentRefunds(db) }));
  app.post('/admin/payments/issues/:id/resolve', admin, async request => {
    const { id } = z.object({ id: z.string().min(1).max(100) }).parse(request.params);
    await repo.resolveIssue(db, requireUser(request), id);
    return { issues: await repo.listIssues(db) };
  });
  app.get('/admin/payments/checkouts/:id', admin, async request => {
    const { id } = checkoutParams.parse(request.params);
    const intent = await repo.findIntent(db, id);
    if (!intent) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông tin thanh toán.');
    return { payment: repo.toPaymentDto(intent, config.publicUrl) };
  });
  // Quyết toán: shop xem số dư và lệnh chi; quản trị viên lập lệnh chi, ghi đã chuyển khoản hoặc hủy.
  app.get('/seller/payouts', { preHandler: requireRole('SELLER') }, async request =>
    settlement.sellerStatement(db, requireUser(request).id));
  app.get('/admin/payouts', admin, async () => settlement.adminOverview(db));
  app.post('/admin/payouts', admin, async (request, reply) => {
    const { sellerId } = createPayoutSchema.parse(request.body);
    return reply.status(201).send({ payout: await settlement.createPayout(db, requireUser(request), sellerId) });
  });
  const payoutParams = z.object({ id: z.uuid() });
  app.post('/admin/payouts/:id/paid', admin, async request => {
    const { id } = payoutParams.parse(request.params);
    const { bankReference } = markPayoutPaidSchema.parse(request.body);
    return { payout: await settlement.settlePayout(db, requireUser(request), id, { paid: bankReference }) };
  });
  app.post('/admin/payouts/:id/cancel', admin, async request => {
    const { id } = payoutParams.parse(request.params);
    return { payout: await settlement.settlePayout(db, requireUser(request), id, { cancel: true }) };
  });
  return app;
}
