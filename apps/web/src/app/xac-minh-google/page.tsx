import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { GoogleOtpForm } from '@/components/auth/GoogleOtpForm';
import { GoogleLogo } from '@/components/auth/GoogleLogo';
import { ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';

export const metadata: Metadata = { title: 'Xác minh đăng nhập Google', robots: { index: false } };

const messages = new Map([
  ['config', 'Đăng nhập Google chưa được cấu hình trên môi trường này. Vui lòng đăng nhập bằng email và mật khẩu.'],
  ['oauth', 'Không thể xác minh tài khoản Google. Vui lòng thử lại.'],
  ['email', 'Không thể gửi email xác minh. Vui lòng thử lại sau.'],
  ['wait', 'Bạn vừa yêu cầu mã. Hãy kiểm tra hộp thư hoặc đợi một phút trước khi thử lại.'],
  ['unavailable', 'Dịch vụ đăng nhập đang bận. Vui lòng thử lại sau ít phút.'],
]);

// Chỉ còn ?status: email và mã OTP không bao giờ đi qua URL, form tự hỏi core (cookie httpOnly).
type VerificationSearchParams = Promise<{ status?: string | string[] }>;

const START_URL = '/api/v1/auth/google/start';

// Phần khung tĩnh được prerender; phần phụ thuộc query (?status) stream trong <Suspense>
// vì cacheComponents không cho đọc searchParams ngoài Suspense.
export default function GoogleVerificationPage({ searchParams }: { searchParams: VerificationSearchParams }) {
  return (
    <main className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        {/* Header với thương hiệu Google & NextShop */}
        <div className="bg-gradient-to-r from-[#273142] to-[#19202c] text-white p-6">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white transition mb-4">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về trang chủ</span>
          </Link>

          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center p-2 shadow-md shrink-0">
              <GoogleLogo className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Xác Minh Đăng Nhập Google</h1>
              <p className="text-slate-300 text-xs mt-0.5">Nhập mã gửi đến email Google của bạn</p>
            </div>
          </div>
        </div>

        <Suspense fallback={<VerificationFallback />}>
          <VerificationBody searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

function VerificationFallback() {
  return (
    <div className="p-6">
      <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
    </div>
  );
}

async function VerificationBody({ searchParams }: { searchParams: VerificationSearchParams }) {
  const resolvedParams = await searchParams;
  const status = typeof resolvedParams.status === 'string' ? resolvedParams.status : undefined;
  const message = status ? messages.get(status) : undefined;

  return (
    <div className="p-6">
      {status === 'sent' ? (
        <GoogleOtpForm />
      ) : (
        <div className="space-y-5 text-center py-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm mb-1">
              {message ? 'Thông báo trạng thái' : 'Yêu cầu mã xác minh'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed max-w-xs mx-auto">
              {message ?? 'Bấm nút bên dưới để nhận mã OTP xác minh qua tài khoản Google của bạn.'}
            </p>
          </div>

          <a
            href={START_URL}
            className="inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-bold text-xs shadow-md transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Nhận mã OTP Google ngay</span>
          </a>
        </div>
      )}

      {/* Footer liên kết trợ giúp */}
      <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-500">
        <Link href="/" className="hover:text-slate-800 transition">
          ← Về trang chủ
        </Link>
        {status === 'sent' && (
          <a
            href={START_URL}
            className="text-amber-700 hover:text-amber-800 transition inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Lấy lại mã OTP mới</span>
          </a>
        )}
      </div>
    </div>
  );
}
