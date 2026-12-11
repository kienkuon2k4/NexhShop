import type { Metadata } from 'next';
import { AuthPageShell } from '@/components/auth/AuthPageShell';
import { ConfirmEmailAction } from '@/components/auth/ConfirmEmailAction';

export const metadata: Metadata = { title: 'Xác nhận email', referrer: 'no-referrer', robots: { index: false } };

export default function ConfirmEmailPage() {
  return (
    <AuthPageShell title="Xác nhận email mới" subtitle="Đổi email đăng nhập tài khoản NextShop">
      <ConfirmEmailAction />
    </AuthPageShell>
  );
}
