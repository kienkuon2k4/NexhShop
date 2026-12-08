import type { Metadata } from 'next';
import { AuthPageShell } from '@/components/auth/AuthPageShell';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';

export const metadata: Metadata = { title: 'Đặt lại mật khẩu | NextShop', referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  return (
    <AuthPageShell title="Đặt Lại Mật Khẩu" subtitle="Tạo mật khẩu mới cho tài khoản NextShop">
      <ResetPasswordForm />
    </AuthPageShell>
  );
}
