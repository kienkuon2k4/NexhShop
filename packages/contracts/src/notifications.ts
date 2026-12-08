import { z } from 'zod';

/** Thông báo trong ứng dụng (service notification). */
export type NotificationDto = {
  /** Tăng dần theo thời gian (dùng làm id sự kiện SSE). */
  id: string;
  kind: string;
  title: string;
  body: string;
  /** Đường dẫn trong web (vd. /tai-khoan?tab=orders). */
  link: string | null;
  read: boolean;
  createdAt: string;
};

export type NotificationListDto = { notifications: NotificationDto[]; unread: number };

/**
 * Đăng ký nhận bản tin (double opt-in): đăng ký → email xác nhận → bấm link mới thành người nhận.
 * Token trong link: 32 byte ngẫu nhiên, base64url.
 */
export const NEWSLETTER_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const newsletterSubscribeSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email({ message: 'Email không hợp lệ.' })),
});
export type NewsletterSubscribeRequest = z.infer<typeof newsletterSubscribeSchema>;

export const newsletterTokenSchema = z.object({
  token: z.string().regex(NEWSLETTER_TOKEN_PATTERN, 'Liên kết không hợp lệ.'),
});

export type NewsletterSubscribeResponse = { status: 'pending'; message: string; devConfirmUrl?: string };
export type NewsletterStatusResponse = { status: 'subscribed' | 'unsubscribed'; email: string };
