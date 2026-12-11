import type { FastifyInstance } from 'fastify';
import { changeEmailRequestSchema, confirmEmailRequestSchema } from '@nextshop/contracts';
import { requireUser } from '@nextshop/platform/auth';
import { AppError } from '@nextshop/platform/http';
import type { RedisClient } from '@nextshop/platform/redis';
import { resendMailer } from '../clients/mailer.ts';
import { emailChangeTokens, passwordResetTokens } from '../data/link-tokens.ts';
import * as repo from '../data/repository.ts';
import { confirmPassword, type IdentityDeps } from './routes.ts';

export type ChangeEmailDeps = IdentityDeps & { redis: RedisClient; fetch: typeof fetch };

/**
 * Đổi email đăng nhập, xác nhận bằng link gửi tới email mới:
 * 1. POST /me/email { newEmail, currentPassword }: đúng mật khẩu thì gửi link `<web>/xac-nhan-email#token=...` tới email
 *    mới (một lần, hết hạn sau 30 phút). Email của tài khoản chưa đổi.
 * 2. POST /auth/email/confirm { token }: đổi email. Không cần đăng nhập, vì link có thể mở trên thiết bị khác.
 *    Email cũ không đăng nhập hay đặt lại mật khẩu được nữa, và nhận một email báo để chủ tài khoản biết.
 * Tài khoản Google chưa có mật khẩu phải tạo mật khẩu trước (xem confirmPassword).
 * Chưa cấu hình email và không phải production: trả link trong response (`devConfirmUrl`) để thử trên máy.
 */
export async function changeEmailRoutes(app: FastifyInstance, deps: ChangeEmailDeps) {
  const { config, db, redis } = deps;
  const mailer = config.otpEmail ? resendMailer({ ...config.otpEmail, fetch: deps.fetch }) : null;
  const echoLink = !mailer && config.env !== 'production';
  const tokens = emailChangeTokens(redis);

  app.post('/me/email', async (request, reply) => {
    const user = requireUser(request);
    const { newEmail, currentPassword } = changeEmailRequestSchema.parse(request.body);
    if (!mailer && !echoLink) {
      throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Chức năng đổi email chưa được cấu hình. Vui lòng liên hệ hỗ trợ.');
    }
    await confirmPassword(request, deps, currentPassword);
    if (newEmail === user.email) throw new AppError(400, 'EMAIL_UNCHANGED', 'Email mới phải khác email hiện tại.');
    const owner = await repo.findCredentialsByEmail(db, newEmail);
    if (owner && owner.id !== user.id) throw repo.emailTaken();
    if (!await tokens.startCooldown(user.id)) {
      throw new AppError(429, 'TOO_MANY_REQUESTS', 'Bạn vừa yêu cầu đổi email. Hãy kiểm tra hộp thư hoặc đợi một phút rồi thử lại.');
    }

    const token = await tokens.issue({ userId: user.id, from: user.email, to: newEmail });
    const link = `${config.publicOrigin}/xac-nhan-email#token=${token}`;
    const accepted = {
      status: 'sent',
      message: `Chúng tôi đã gửi link xác nhận tới ${newEmail}. Email chỉ được đổi sau khi bạn bấm link đó (hiệu lực 30 phút).`,
    };
    if (!mailer) return reply.status(202).send({ ...accepted, devConfirmUrl: link });
    const sent = await mailer({
      to: newEmail,
      subject: 'Xác nhận email mới của tài khoản NextShop',
      text: [
        `Bạn vừa yêu cầu dùng địa chỉ này để đăng nhập NextShop, thay cho ${user.email}.`,
        'Mở link sau để xác nhận (hiệu lực 30 phút, dùng một lần):',
        link,
        '',
        'Nếu bạn không yêu cầu, hãy bỏ qua email này: tài khoản không thay đổi gì.',
      ].join('\n'),
    });
    if (!sent) {
      await tokens.revoke(user.id);
      await tokens.endCooldown(user.id);
      request.log.warn({ userId: user.id }, 'Không gửi được email xác nhận đổi email');
      throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Không gửi được email lúc này. Vui lòng kiểm tra địa chỉ hoặc thử lại sau ít phút.');
    }
    return reply.status(202).send(accepted);
  });

  app.post('/auth/email/confirm', async request => {
    const { token } = confirmEmailRequestSchema.parse(request.body);
    const change = await tokens.redeem(token);
    if (!change || !await repo.changePrimaryEmail(db, change)) {
      throw new AppError(400, 'INVALID_EMAIL_TOKEN', 'Link xác nhận không hợp lệ, đã dùng hoặc đã hết hạn. Vui lòng yêu cầu đổi email lại.');
    }
    // Link đặt lại mật khẩu đã gửi tới email cũ không được dùng nữa.
    await passwordResetTokens(redis).revoke(change.userId);
    request.log.info({ userId: change.userId }, 'Đã đổi email');
    const noticed = await mailer?.({
      to: change.from,
      subject: 'Email đăng nhập NextShop của bạn đã đổi',
      text: [
        `Email đăng nhập tài khoản NextShop của bạn vừa đổi thành ${change.to}. Địa chỉ này không đăng nhập được nữa.`,
        'Nếu không phải bạn, hãy liên hệ hỗ trợ NextShop ngay.',
      ].join('\n'),
    });
    if (noticed === false) request.log.warn({ userId: change.userId }, 'Không gửi được email báo đổi email tới địa chỉ cũ');
    return { email: change.to };
  });
}
