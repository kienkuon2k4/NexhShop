import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '@nextshop/platform/http';
import type { RedisClient } from '@nextshop/platform/redis';
import { findOrCreateGoogleUser } from '../data/repository.ts';
import { startSession, type IdentityDeps } from './routes.ts';

const STATE_COOKIE = 'nextshop_google_state';
const TICKET_COOKIE = 'nextshop_google_otp';
const STATE_SECONDS = 600;
const OTP_SECONDS = 300;
const OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;

// Không cấu hình Google (chỉ ngoài production): đăng nhập bằng một tài khoản Google demo cố định.
// Không cho chọn email, để chế độ demo không thể dùng đăng nhập vào tài khoản có sẵn.
export const DEMO_GOOGLE_PROFILE = { subject: 'demo', email: 'khachhang.google@gmail.com', name: 'Nguyễn Google (Khách Hàng)' };

type Profile = typeof DEMO_GOOGLE_PROFILE;
type Challenge = Profile & { digest: string; devCode?: string };

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const otpDigest = (ticket: string, code: string) => createHash('sha256').update(ticket).update(code).digest('hex');
const keys = {
  state: (state: string) => `google:state:${hash(state)}`,
  otp: (ticket: string) => `google:otp:${hash(ticket)}`,
  attempts: (ticket: string) => `google:otp-attempts:${hash(ticket)}`,
  cooldown: (email: string) => `google:otp-cooldown:${email}`,
};

export type GoogleDeps = IdentityDeps & { redis: RedisClient; fetch: typeof fetch };

/**
 * Đăng nhập Google hai bước: Google xác minh email, sau đó mã OTP 6 số gửi tới email đó.
 * Trạng thái OAuth và mã OTP lưu trong Redis (chỉ lưu hash), ràng buộc với trình duyệt bằng cookie httpOnly.
 */
export async function googleRoutes(app: FastifyInstance, deps: GoogleDeps) {
  const { config, db, redis } = deps;
  const origin = config.publicOrigin;
  const callbackUrl = `${origin}/api/v1/auth/google/callback`;
  // Hiện mã OTP trên màn hình chỉ khi chưa có dịch vụ email và không phải production.
  const echoCode = !config.otpEmail && config.env !== 'production';

  const cookieOptions = (maxAge: number) => ({
    path: '/', httpOnly: true, sameSite: 'lax' as const, secure: config.cookieSecure, maxAge,
  });
  const toVerifyPage = (reply: FastifyReply, status: string) =>
    reply.header('Cache-Control', 'no-store').redirect(`${origin}/xac-minh-google?status=${status}`);

  async function sendCode(email: string, code: string) {
    if (!config.otpEmail) return echoCode;
    try {
      const response = await deps.fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.otpEmail.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: config.otpEmail.from,
          to: [email],
          subject: 'Mã xác minh đăng nhập NextShop',
          text: `Mã xác minh NextShop của bạn là ${code}. Mã có hiệu lực trong 5 phút. Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này.`,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Tạo mã OTP cho định danh đã xác minh, gửi email, rồi chuyển sang trang nhập mã. */
  async function issueChallenge(request: FastifyRequest, reply: FastifyReply, profile: Profile) {
    const cooled = await redis.set(keys.cooldown(profile.email), '1', { NX: true, EX: RESEND_COOLDOWN_SECONDS });
    if (cooled === null) return toVerifyPage(reply, 'wait');
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const ticket = randomBytes(32).toString('base64url');
    if (!await sendCode(profile.email, code)) {
      await redis.del(keys.cooldown(profile.email));
      return toVerifyPage(reply, 'email');
    }
    const previous = request.cookies[TICKET_COOKIE];
    if (previous) await redis.del([keys.otp(previous), keys.attempts(previous)]);
    const challenge: Challenge = { ...profile, digest: otpDigest(ticket, code), ...(echoCode ? { devCode: code } : {}) };
    await redis.set(keys.otp(ticket), JSON.stringify(challenge), { EX: OTP_SECONDS });
    reply.setCookie(TICKET_COOKIE, ticket, cookieOptions(OTP_SECONDS));
    return toVerifyPage(reply, 'sent');
  }

  app.get('/auth/google/start', async (request, reply) => {
    if (!config.google) {
      if (config.env === 'production') return toVerifyPage(reply, 'config');
      return issueChallenge(request, reply, DEMO_GOOGLE_PROFILE);
    }
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    await redis.set(keys.state(state), verifier, { EX: STATE_SECONDS });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    reply.setCookie(STATE_COOKIE, state, cookieOptions(STATE_SECONDS));
    return reply.header('Cache-Control', 'no-store').redirect(url.toString());
  });

  const callbackQuery = z.object({ code: z.string().min(1).max(2048), state: z.string().min(1).max(200) });

  app.get('/auth/google/callback', async (request, reply) => {
    reply.clearCookie(STATE_COOKIE, { path: '/' });
    const parsed = callbackQuery.safeParse(request.query);
    const cookieState = request.cookies[STATE_COOKIE];
    if (!config.google || !parsed.success || !cookieState || parsed.data.state !== cookieState) {
      return toVerifyPage(reply, 'oauth');
    }
    // Mỗi state chỉ dùng một lần.
    const verifier = await redis.getDel(keys.state(cookieState));
    if (!verifier) return toVerifyPage(reply, 'oauth');

    let profile: Profile;
    try {
      const token = await deps.fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          code: parsed.data.code,
          client_id: config.google.clientId,
          client_secret: config.google.clientSecret,
          code_verifier: verifier,
          grant_type: 'authorization_code',
          redirect_uri: callbackUrl,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const accessToken = token.ok ? (await token.json() as { access_token?: unknown }).access_token : null;
      if (typeof accessToken !== 'string' || !accessToken) return toVerifyPage(reply, 'oauth');
      const info = await deps.fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!info.ok) return toVerifyPage(reply, 'oauth');
      const data = await info.json() as { email?: unknown; email_verified?: unknown; sub?: unknown; name?: unknown };
      if (data.email_verified !== true || typeof data.email !== 'string' || !data.email
        || typeof data.sub !== 'string' || !data.sub) return toVerifyPage(reply, 'oauth');
      const email = data.email.toLowerCase();
      const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 80) : email.split('@')[0];
      profile = { subject: data.sub, email, name: name.length >= 2 ? name : email };
    } catch (error) {
      request.log.warn({ err: error instanceof Error ? error.message : error }, 'Không xác minh được tài khoản Google');
      return toVerifyPage(reply, 'unavailable');
    }
    return issueChallenge(request, reply, profile);
  });

  /** Thông tin mã đang chờ cho trang nhập mã: email nhận mã, và mã (chỉ khi chạy demo không có dịch vụ email). */
  app.get('/auth/google/challenge', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const ticket = request.cookies[TICKET_COOKIE];
    const raw = ticket ? await redis.get(keys.otp(ticket)) : null;
    if (!raw) return { challenge: null };
    const challenge = JSON.parse(raw) as Challenge;
    return { challenge: { email: challenge.email, devCode: challenge.devCode ?? null } };
  });

  const verifyBody = z.object({ code: z.string().regex(/^\d{6}$/, 'Vui lòng nhập chính xác mã OTP gồm 6 chữ số.') });

  app.post('/auth/google/verify', async (request, reply) => {
    const { code } = verifyBody.parse(request.body);
    const ticket = request.cookies[TICKET_COOKIE];
    const raw = ticket ? await redis.get(keys.otp(ticket)) : null;
    if (!ticket || !raw) {
      throw new AppError(410, 'OTP_EXPIRED',
        'Mã OTP đã hết hiệu lực hoặc phiên xác minh đã quá hạn. Vui lòng bấm Đăng nhập lại để nhận mã mới.');
    }
    const challenge = JSON.parse(raw) as Challenge;
    const expected = Buffer.from(challenge.digest, 'hex');
    const actual = Buffer.from(otpDigest(ticket, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      const failures = await redis.incr(keys.attempts(ticket));
      if (failures === 1) await redis.expire(keys.attempts(ticket), OTP_SECONDS);
      if (failures >= OTP_ATTEMPTS) {
        await redis.del([keys.otp(ticket), keys.attempts(ticket)]);
        reply.clearCookie(TICKET_COOKIE, { path: '/' });
        throw new AppError(429, 'OTP_LOCKED', 'Bạn đã nhập sai mã 5 lần. Vui lòng tạo mã OTP mới để tiếp tục.');
      }
      throw new AppError(400, 'OTP_INVALID', `Mã OTP không chính xác. Bạn còn ${OTP_ATTEMPTS - failures} lần thử.`);
    }
    // Mã chỉ dùng một lần: xóa trước khi tạo phiên; hai yêu cầu cùng lúc thì chỉ một yêu cầu xóa được.
    if (!await redis.del(keys.otp(ticket))) throw new AppError(410, 'OTP_EXPIRED', 'Mã OTP đã được sử dụng.');
    await redis.del(keys.attempts(ticket));
    reply.clearCookie(TICKET_COOKIE, { path: '/' });
    const user = await findOrCreateGoogleUser(db, challenge);
    if (request.sessionToken) await deps.sessions.destroy(request.sessionToken);
    await startSession(reply, deps, user.id);
    return { user };
  });
}
