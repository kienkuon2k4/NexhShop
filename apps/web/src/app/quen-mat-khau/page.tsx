import type { Metadata } from 'next';
import { AuthPageShell } from '@/components/auth/AuthPageShell';
import { ForgotPasswordForm } from '@/components/auth/ForgotPasswordForm';

export const metadata: Metadata = { title: 'Quên mật khẩu | NextShop' };

export default function ForgotPasswordPage() {
  return (
    <AuthPageShell title="Quên Mật Khẩu" subtitle="Nhận liên kết đặt lại mật khẩu qua email">
      <ForgotPasswordForm />
    </AuthPageShell>
  );
}
