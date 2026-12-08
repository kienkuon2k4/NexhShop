import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { newsletterSubscribeSchema, newsletterTokenSchema, type NewsletterSubscribeResponse } from '@nextshop/contracts';
import { withTransaction, type Db } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import type { Config } from '../config.ts';
import * as newsletter from '../data/newsletter.ts';
import type { EmailSender } from '../domain/email.ts';
import { escape } from '../domain/templates.ts';

const newToken = () => randomBytes(32).toString('base64url');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const invalidLink = () =>
  new AppError(400, 'INVALID_NEWSLETTER_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng đăng ký lại.');

const PENDING_MESSAGE =
  'Cảm ơn bạn! Hãy mở email chúng tôi vừa gửi và bấm link xác nhận (hiệu lực 24 giờ) để hoàn tất đăng ký nhận tin.';

export function confirmationEmail(webUrl: string, confirmToken: string, unsubscribeToken: string) {
  const confirmUrl = `${webUrl}/nhan-tin#confirm=${confirmToken}`;
  const unsubscribeUrl = `${webUrl}/nhan-tin#unsubscribe=${unsubscribeToken}`;
  return {
    confirmUrl,
    subject: 'Xác nhận đăng ký nhận tin NextShop',
    html: `<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;color:#0f172a">
<h2 style="margin:0 0 8px">Xác nhận đăng ký nhận tin</h2>
<p style="margin:0 0 16px">Bạn (hoặc ai đó) vừa đăng ký nhận ưu đãi và tin khuyến mãi từ NextShop bằng email này.
Bấm nút bên dưới trong 24 giờ để xác nhận. Nếu không phải bạn, hãy bỏ qua email này.</p>
<p><a href="${escape(confirmUrl)}" style="background:#f59e0b;color:#0f172a;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold">Xác nhận đăng ký</a></p>
<p style="color:#64748b;font-size:12px">Không muốn nhận email từ NextShop nữa? <a href="${escape(unsubscribeUrl)}">Hủy đăng ký</a>.</p>
</body></html>`,
  };
}

/**
 * Bản tin NextShop (double opt-in, không cần tài khoản):
 * - POST /newsletter/subscribe { email }: gửi email xác nhận. Trả lời như nhau dù email đã đăng ký hay chưa
 *   (không dò được ai đang nhận tin); mỗi email một yêu cầu mỗi phút.
 * - POST /newsletter/confirm { token }: bấm link trong email → SUBSCRIBED.
 * - POST /newsletter/unsubscribe { token }: hủy bằng link có trong mọi email.
 * Token đi sau dấu # của link và trang web gửi bằng POST khi người dùng bấm nút, nên trình quét link trong
 * hộp thư không tự xác nhận/hủy. Chưa cấu hình email và không phải production: trả `devConfirmUrl` để thử.
 */
export async function newsletterRoutes(app: FastifyInstance, { config, db, sender }: {
  config: Config;
  db: Db;
  sender: EmailSender | null;
}) {
  const echoLink = !sender && config.env !== 'production';

  app.post('/newsletter/subscribe', async (request, reply) => {
    const { email } = newsletterSubscribeSchema.parse(request.body);
    if (!sender && !echoLink) {
      throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Chức năng nhận tin tạm thời chưa hoạt động. Vui lòng thử lại sau.');
    }
    const confirmToken = newToken();
    const outcome = await withTransaction(db, client =>
      newsletter.requestSubscription(client, email, hash(confirmToken), newToken()));
    if (outcome.kind === 'cooldown') {
      throw new AppError(429, 'TOO_MANY_REQUESTS', 'Bạn vừa đăng ký bằng email này. Hãy kiểm tra hộp thư hoặc đợi một phút rồi thử lại.');
    }
    const response: NewsletterSubscribeResponse = { status: 'pending', message: PENDING_MESSAGE };
    if (outcome.kind === 'confirm') {
      const message = confirmationEmail(config.webUrl, confirmToken, outcome.unsubscribeToken);
      if (sender) {
        const result = await sender({ id: randomUUID(), from: config.emailFrom, to: email, subject: message.subject, html: message.html });
        if (!result.ok) {
          await newsletter.releaseRequest(db, email);
          request.log.warn({ error: result.error }, 'Không gửi được email xác nhận nhận tin');
          throw new AppError(503, 'EMAIL_FAILED', 'Không gửi được email xác nhận. Vui lòng thử lại sau.');
        }
      } else {
        response.devConfirmUrl = message.confirmUrl;
      }
    }
    return reply.status(202).send(response);
  });

  app.post('/newsletter/confirm', async request => {
    const { token } = newsletterTokenSchema.parse(request.body);
    const email = await newsletter.confirm(db, hash(token));
    if (!email) throw invalidLink();
    return { status: 'subscribed', email };
  });

  app.post('/newsletter/unsubscribe', async request => {
    const { token } = newsletterTokenSchema.parse(request.body);
    const email = await newsletter.unsubscribe(db, token);
    if (!email) throw invalidLink();
    return { status: 'unsubscribed', email };
  });
}
