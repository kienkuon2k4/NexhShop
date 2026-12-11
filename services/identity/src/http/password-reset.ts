import type { FastifyInstance } from 'fastify';
import { forgotPasswordRequestSchema, resetPasswordRequestSchema } from '@nextshop/contracts';
import { AppError } from '@nextshop/platform/http';
import type { RedisClient } from '@nextshop/platform/redis';
import { resendMailer } from '../clients/mailer.ts';
import { passwordResetTokens } from '../data/link-tokens.ts';
import * as repo from '../data/repository.ts';
import { hashPassword } from '../domain/passwords.ts';
import { startSession, type IdentityDeps } from './routes.ts';

export type PasswordResetDeps = IdentityDeps & { redis: RedisClient; fetch: typeof fetch };

/**
 * Quên mật khẩu bằng link qua email:
 * 1. POST /auth/password/forgot { email }: email có tài khoản thì gửi link `<web>/dat-lai-mat-khau#token=...`
 *    (token 32 byte, một lần, hết hạn sau 30 phút). Trả lời giống nhau dù email có tài khoản hay không,
 *    để không dò được email nào đã đăng ký. Mỗi email một yêu cầu mỗi phút.
 * 2. POST /auth/password/reset { token, password }: đặt mật khẩu mới, thu hồi mọi phiên cũ (kẻ đã chiếm phiên
 *    bị đăng xuất), xóa đếm đăng nhập sai, rồi đăng nhập luôn bằng phiên mới.
 * Token nằm sau dấu # nên không đi qua server web, log hay header Referer.
 * Chưa cấu hình email và không phải production: trả link trong response (`devResetUrl`) để thử trên máy.
 */
export async function passwordResetRoutes(app: FastifyInstance, deps: PasswordResetDeps) {
  const { config, db, redis, sessions, throttle } = deps;
  const mailer = config.otpEmail ? resendMailer({ ...config.otpEmail, fetch: deps.fetch }) : null;
  const echoLink = !mailer && config.env !== 'production';
  const tokens = passwordResetTokens(redis);

  app.post('/auth/password/forgot', async (request, reply) => {
    const { email } = forgotPasswordRequestSchema.parse(request.body);
    if (!mailer && !echoLink) {
      throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Chức năng đặt lại mật khẩu qua email chưa được cấu hình. Vui lòng liên hệ hỗ trợ.');
    }
    const accepted = { status: 'sent', message: 'Nếu email này đã đăng ký, chúng tôi đã gửi link đặt lại mật khẩu. Link có hiệu lực 30 phút.' };

    // Giới hạn theo email (kể cả email không có tài khoản, để thời gian trả lời không lộ thông tin).
    if (!await tokens.startCooldown(email)) {
      throw new AppError(429, 'TOO_MANY_REQUESTS', 'Bạn vừa yêu cầu đặt lại mật khẩu. Hãy kiểm tra hộp thư hoặc đợi một phút rồi thử lại.');
    }
    const credentials = await repo.findCredentialsByEmail(db, email);
    if (!credentials) return reply.status(202).send(accepted);

    const token = await tokens.issue({ userId: credentials.id, email });
    const link = `${config.publicOrigin}/dat-lai-mat-khau#token=${token}`;

    if (!mailer) return reply.status(202).send({ ...accepted, devResetUrl: link });
    const sent = await mailer({
      to: email,
      subject: 'Đặt lại mật khẩu NextShop',
      text: [
        'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản NextShop của bạn.',
        `Mở link sau để đặt mật khẩu mới (hiệu lực 30 phút, dùng một lần):`,
        link,
        '',
        'Nếu bạn không yêu cầu, hãy bỏ qua email này: mật khẩu hiện tại vẫn giữ nguyên.',
      ].join('\n'),
    });
    if (!sent) {
      await tokens.revoke(credentials.id);
      await tokens.endCooldown(email);
      request.log.warn({ userId: credentials.id }, 'Không gửi được email đặt lại mật khẩu');
      throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Không gửi được email lúc này. Vui lòng thử lại sau ít phút.');
    }
    return reply.status(202).send(accepted);
  });

  app.post('/auth/password/reset', async (request, reply) => {
    const { token, password } = resetPasswordRequestSchema.parse(request.body);
    const entry = await tokens.redeem(token);
    if (!entry || !await repo.setPasswordHash(db, entry.userId, await hashPassword(password))) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'Link đặt lại mật khẩu không hợp lệ, đã dùng hoặc đã hết hạn. Vui lòng yêu cầu link mới.');
    }
    await throttle.clear(entry.email);
    await sessions.revokeAll(entry.userId);
    await startSession(reply, deps, entry.userId);
    request.log.info({ userId: entry.userId }, 'Đã đặt lại mật khẩu');
    return { user: await repo.findUserById(db, entry.userId) };
  });
}
