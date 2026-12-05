import { Suspense } from 'react';
import Link from 'next/link';
import { GoogleOtpForm } from '@/components/auth/GoogleOtpForm';
import { ShieldCheck, ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';

const messages = new Map([
  ['config', 'Đăng nhập Google đang được chạy ở chế độ bảo mật mô phỏng trên môi trường này.'],
  ['oauth', 'Không thể xác minh tài khoản Google. Vui lòng thử lại.'],
  ['email', 'Không thể gửi email xác minh. Vui lòng thử lại sau.'],
  ['wait', 'Bạn vừa yêu cầu mã. Hãy kiểm tra hộp thư hoặc đợi một phút trước khi thử lại.'],
  ['unavailable', 'Dịch vụ đăng nhập đang bận. Vui lòng thử lại sau ít phút.'],
]);

type VerificationSearchParams = Promise<{
  status?: string | string[];
  code?: string | string[];
  email?: string | string[];
  ticket?: string | string[];
}>;

// Phần khung tĩnh được prerender; phần phụ thuộc query (?status, ?code...) stream trong <Suspense>
// vì cacheComponents không cho đọc searchParams ngoài Suspense.
export default function GoogleVerificationPage({ searchParams }: { searchParams: VerificationSearchParams }) {
  return (
    <main className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        {/* Header với thương hiệu Google & NextShop */}
        <div className="bg-gradient-to-r from-[#273142] to-[#19202c] text-white p-6">
          <div className="flex items-center justify-between mb-4">
            <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white transition">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về trang chủ</span>
            </Link>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>256-bit SSL</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center p-2 shadow-md shrink-0">
              <svg className="w-7 h-7" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.04h3.86c2.26-2.09 3.68-5.17 3.68-9.14z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3.04c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.27v3.13C3.25 21.31 7.31 24 12 24z"/>
                <path fill="#FBBC05" d="M5.27 14.25c-.25-.72-.38-1.49-.38-2.25s.13-1.53.38-2.25V6.62H1.27C.46 8.24 0 10.06 0 12s.46 3.76 1.27 5.38l4-3.13z"/>
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.27 6.62l4 3.13c.95-2.85 3.6-4.96 6.73-4.96z"/>
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Xác Minh Đăng Nhập Google</h1>
              <p className="text-slate-300 text-xs mt-0.5">Hệ thống chứng thực an toàn NextShop ID</p>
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
  const code = typeof resolvedParams.code === 'string' ? resolvedParams.code : undefined;
  const email = typeof resolvedParams.email === 'string' ? resolvedParams.email : undefined;
  const ticket = typeof resolvedParams.ticket === 'string' ? resolvedParams.ticket : undefined;
  const message = status ? messages.get(status) : undefined;

  return (
    <div className="p-6">
      {status === 'sent' ? (
        <GoogleOtpForm initialCode={code} email={email} ticket={ticket} />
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
            href="/api/auth/google"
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
            href={email ? `/api/auth/google?email=${encodeURIComponent(email)}` : '/api/auth/google'}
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
