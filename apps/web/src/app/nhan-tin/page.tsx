import type { Metadata } from 'next';
import { AuthPageShell } from '@/components/auth/AuthPageShell';
import { NewsletterAction } from '@/components/layout/NewsletterAction';

export const metadata: Metadata = { title: 'Đăng ký nhận tin', referrer: 'no-referrer' };

export default function NewsletterPage() {
  return (
    <AuthPageShell title="Bản Tin NextShop" subtitle="Ưu đãi và mã giảm giá gửi qua email">
      <NewsletterAction />
    </AuthPageShell>
  );
}
