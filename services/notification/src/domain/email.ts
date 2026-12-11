import type { Db } from '@nextshop/platform/db';
import { internalApi } from '@nextshop/contracts';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';

type Log = { info: (obj: object, message: string) => void; warn: (obj: object, message: string) => void };

export type EmailMessage = { id: string; from: string; to: string; subject: string; html: string };
/** Kết quả gửi: ok (có id phía nhà cung cấp), hoặc lỗi tạm thời (thử lại) / vĩnh viễn (bỏ cuộc). */
export type SendResult = { ok: true; providerId: string | null } | { ok: false; retry: boolean; error: string };
export type EmailSender = (message: EmailMessage) => Promise<SendResult>;

/**
 * Gửi qua Resend. Idempotency-Key = id email: lần thử lại sau khi đã gửi được (nhưng mất phản hồi) không gửi hai lần.
 */
export function resendSender(apiKey: string, fetchImpl: typeof fetch = fetch): EmailSender {
  return async message => {
    let response: Response;
    try {
      response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': message.id },
        body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, html: message.html }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      return { ok: false, retry: true, error: `Không gọi được Resend: ${(error as Error).message}` };
    }
    const data = await response.json().catch(() => null) as { id?: string; message?: string } | null;
    if (response.ok) return { ok: true, providerId: data?.id ?? null };
    const retry = response.status === 429 || response.status >= 500;
    return { ok: false, retry, error: `Resend ${response.status}: ${data?.message ?? response.statusText}`.slice(0, 500) };
  };
}

/** Gửi vào hộp thư thử Mailpit (chạy ở máy dev, không gửi ra ngoài). */
export function mailpitSender(url: string, fetchImpl: typeof fetch = fetch): EmailSender {
  return async message => {
    const from = /^(.*?)\s*<([^<>]+)>$/.exec(message.from.trim());
    try {
      const response = await fetchImpl(`${url}/api/v1/send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          From: from ? { Name: from[1], Email: from[2] } : { Email: message.from },
          To: [{ Email: message.to }], Subject: message.subject, HTML: message.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await response.json().catch(() => null) as { ID?: string; Error?: string } | null;
      if (response.ok) return { ok: true, providerId: data?.ID ?? null };
      return { ok: false, retry: response.status >= 500, error: `Mailpit ${response.status}: ${data?.Error ?? response.statusText}`.slice(0, 500) };
    } catch (error) {
      return { ok: false, retry: true, error: `Không gọi được Mailpit: ${(error as Error).message}` };
    }
  };
}

/**
 * Nơi gửi email theo cấu hình; null: chưa có nơi nào. Đang dùng hộp thư thử thì chỉ người nhận được nêu rõ mới nhận
 * email thật, để dữ liệu demo không gửi nhầm tới địa chỉ của người khác.
 */
export function createSender(config: { resendApiKey: string | null; mailCatcherUrl: string | null; emailRealRecipients: string[] },
  fetchImpl: typeof fetch = fetch): EmailSender | null {
  const real = config.resendApiKey ? resendSender(config.resendApiKey, fetchImpl) : null;
  const catcher = config.mailCatcherUrl ? mailpitSender(config.mailCatcherUrl, fetchImpl) : null;
  if (!real || !catcher) return real ?? catcher;
  return message => (config.emailRealRecipients.includes(message.to.toLowerCase()) ? real : catcher)(message);
}

const MAX_ATTEMPTS = 8;
/** Giữ chỗ email đang gửi: tiến trình chết giữa chừng thì sau khoảng này bản khác gửi lại (idempotency-key chặn trùng). */
const LEASE_MS = 5 * 60_000;
const backoffMs = (attempts: number) => Math.min(30_000 * 2 ** (attempts - 1), 6 * 3600_000);

type EmailRow = { id: string; user_id: string; subject: string; html: string; attempts: number };

/**
 * Gửi một lượt các email đến hạn. Nhận việc bằng cách dời next_attempt_at (SKIP LOCKED) rồi mới gọi ra ngoài,
 * để không giữ transaction trong lúc chờ nhà cung cấp và nhiều bản service không gửi trùng.
 * Email người nhận lấy từ identity lúc gửi (không lưu sẵn khi nhận sự kiện).
 */
export async function sendDueEmails(deps: {
  db: Db;
  sender: EmailSender | null;
  identity: InternalClient;
  from: string;
  log: Log;
  batch?: number;
}) {
  const { db, sender, identity, from, log } = deps;
  const { rows } = await db.query<EmailRow>(`
    UPDATE notification.emails SET next_attempt_at = now() + make_interval(secs => $1), attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM notification.emails WHERE status = 'PENDING' AND next_attempt_at <= now()
      ORDER BY next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED)
    RETURNING id, user_id, subject, html, attempts`, [LEASE_MS / 1000, deps.batch ?? 20]);
  if (!rows.length) return 0;

  if (!sender) {
    await db.query(`
      UPDATE notification.emails SET status = 'SKIPPED', last_error = 'Chưa cấu hình nhà cung cấp email'
      WHERE id = ANY($1)`, [rows.map(row => row.id)]);
    return rows.length;
  }

  let emails: Map<string, string>;
  try {
    const { users } = await callInternal(identity, internalApi.usersLookup, {
      body: { ids: [...new Set(rows.map(row => row.user_id))] },
    });
    emails = new Map(users.filter(user => user.email).map(user => [user.id, user.email!]));
  } catch (error) {
    // Identity tạm không trả lời: trả các email về hàng chờ, thử lại sau.
    await db.query(`
      UPDATE notification.emails SET next_attempt_at = now() + interval '30 seconds', attempts = attempts - 1, last_error = $2
      WHERE id = ANY($1)`, [rows.map(row => row.id), (error as Error).message]);
    log.warn({ err: error }, 'Không lấy được email người nhận, thử lại sau');
    return 0;
  }

  for (const row of rows) {
    const to = emails.get(row.user_id);
    if (!to) {
      await db.query(`UPDATE notification.emails SET status = 'SKIPPED', last_error = 'Người nhận không có email' WHERE id = $1`, [row.id]);
      continue;
    }
    const result = await sender({ id: row.id, from, to, subject: row.subject, html: row.html });
    if (result.ok) {
      await db.query(`
        UPDATE notification.emails SET status = 'SENT', to_email = $2, provider_id = $3, sent_at = now(), last_error = NULL
        WHERE id = $1`, [row.id, to, result.providerId]);
    } else if (result.retry && row.attempts < MAX_ATTEMPTS) {
      await db.query(`
        UPDATE notification.emails SET to_email = $2, last_error = $3, next_attempt_at = now() + make_interval(secs => $4)
        WHERE id = $1`, [row.id, to, result.error, backoffMs(row.attempts) / 1000]);
    } else {
      await db.query(`UPDATE notification.emails SET status = 'FAILED', to_email = $2, last_error = $3 WHERE id = $1`,
        [row.id, to, result.error]);
      log.warn({ emailId: row.id, error: result.error }, 'Bỏ gửi email');
    }
  }
  return rows.length;
}

/** Chạy sendDueEmails định kỳ; lượt đầy (còn việc) thì chạy tiếp ngay. */
export function startEmailLoop(deps: Parameters<typeof sendDueEmails>[0], intervalMs = 5000) {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> = Promise.resolve();
  const batch = deps.batch ?? 20;
  const tick = () => {
    running = sendDueEmails(deps).then(count => count >= batch ? 0 : intervalMs, error => {
      deps.log.warn({ err: error }, 'Lượt gửi email lỗi');
      return intervalMs;
    }).then(delay => {
      if (!stopped) timer = setTimeout(tick, delay);
    });
  };
  timer = setTimeout(tick, 1000);
  return {
    async close() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
