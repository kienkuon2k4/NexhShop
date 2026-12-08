/** Gửi email giao dịch của identity (mã OTP, link đặt lại mật khẩu). */
export type Mailer = (message: { to: string; subject: string; text: string }) => Promise<boolean>;

/** Gửi qua Resend (https://resend.com). Trả về false khi Resend từ chối hoặc không trả lời trong 8 giây. */
export function resendMailer(options: { apiKey: string; from: string; fetch: typeof fetch }): Mailer {
  return async ({ to, subject, text }) => {
    try {
      const response = await options.fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: options.from, to: [to], subject, text }),
        signal: AbortSignal.timeout(8_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}
