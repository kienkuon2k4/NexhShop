'use client';

import React, { useState } from 'react';
import { 
  X, 
  Lock, 
  Mail, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  ArrowRight,
  User as UserIcon,
  ShieldAlert,
  CheckCircle2,
  KeyRound
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { CoreApiError } from '@/lib/core-api';
import { UserRole } from '@/types';
import { validateEmail, validateFullName } from '@/utils/validators';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetRoleNotice?: {
    requiredRole: UserRole;
    message: string;
  };
  onLoginSuccess?: (role: UserRole) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  targetRoleNotice,
  onLoginSuccess
}) => {
  const { login, register } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Xóa sạch thông tin nhập sẵn mỗi khi mở modal
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setEmailInput('');
      setPasswordInput('');
      setNameInput('');
      setErrorMsg('');
      setSuccessNotice(null);
    }
  }

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    if (isSubmitting) return;
    e.preventDefault();
    setErrorMsg('');

    const emailCheck = validateEmail(emailInput);
    if (!emailCheck.isValid) {
      setErrorMsg(emailCheck.message || 'Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    if (isRegisterMode) {
      if (nameInput.trim()) {
        const nameCheck = validateFullName(nameInput);
        if (!nameCheck.isValid) {
          setErrorMsg(nameCheck.message || 'Họ và tên không đúng định dạng.');
          return;
        }
      }
    }

    if (!passwordInput) {
      setErrorMsg('Vui lòng nhập mật khẩu.');
      return;
    }
    // Khớp với PASSWORD_MIN_LENGTH của @nextshop/contracts; server vẫn kiểm tra lại.
    if (isRegisterMode && passwordInput.length < 8) {
      setErrorMsg('Mật khẩu tối thiểu 8 ký tự.');
      return;
    }

    const email = emailInput.trim().toLowerCase();
    setIsSubmitting(true);
    try {
      // 1. Đăng ký tài khoản người mua mới
      if (isRegisterMode) {
        const user = await register(email, passwordInput, nameInput.trim() || undefined);
        setSuccessNotice(`Đăng ký thành công tài khoản "${user.name}"! Quyền tài khoản: Người Mua Hàng.`);
        setTimeout(() => {
          setSuccessNotice(null);
          onClose();
          onLoginSuccess?.(user.role);
        }, 800);
        return;
      }

      // 2. Đăng nhập: quyền do server quyết định
      const user = await login(email, passwordInput);
      const roleLabels: Record<UserRole, string> = {
        ADMIN: '🛡️ Quản Trị Viên Toàn Sàn (Super Admin)',
        SELLER: '🏪 Chủ Gian Hàng (Seller Central)',
        CUSTOMER: '👤 Khách Mua Hàng (Customer)'
      };
      setSuccessNotice(`Đăng nhập thành công! Phân quyền tài khoản: ${roleLabels[user.role]}`);
      setTimeout(() => {
        setSuccessNotice(null);
        onClose();
        onLoginSuccess?.(user.role);
      }, 600);
    } catch (error) {
      setErrorMsg(error instanceof CoreApiError ? error.message : 'Không thể đăng nhập. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden text-xs">
        
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-[#273142] to-[#19202c] text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center font-black shadow-md">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-white">
                {isRegisterMode ? 'Đăng Ký Tài Khoản Mới' : 'Đăng Nhập Hệ Thống'}
              </h3>
              <p className="text-slate-300 text-[11px]">
                {isRegisterMode 
                  ? 'Tạo tài khoản mua sắm và bán hàng trên NextShop' 
                  : 'Phân quyền tự động theo thông tin tài khoản của bạn'}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thông báo nếu đang bị chặn quyền truy cập */}
        {targetRoleNotice && (
          <div className="bg-amber-50 border-b border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-900">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <strong className="font-bold block text-amber-950">
                Khu vực yêu cầu quyền: {targetRoleNotice.requiredRole === 'ADMIN' ? 'Quản Trị Viên (ADMIN)' : 'Người Bán (SELLER)'}
              </strong>
              {targetRoleNotice.message}
            </div>
          </div>
        )}

        {/* Thông báo thành công */}
        {successNotice && (
          <div className="p-3.5 bg-emerald-600 text-white font-bold text-xs flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successNotice}</span>
          </div>
        )}

        {/* Form Đăng Nhập / Đăng Ký Chính Thức */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[11px] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isRegisterMode && (
            <div>
              <label className="font-bold text-slate-700 block mb-1">Họ và tên của bạn *</label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input 
                  type="text" 
                  required
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn An"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
                />
              </div>
            </div>
          )}

          <div>
            <label className="font-bold text-slate-700 block mb-1">Địa chỉ Email đăng nhập *</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input 
                type="email" 
                required
                value={emailInput}
                onChange={(e) => { setEmailInput(e.target.value); setErrorMsg(''); }}
                placeholder="Nhập email của bạn..." 
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Mật khẩu *</label>
              {!isRegisterMode && (
                <button 
                  type="button" 
                  onClick={() => alert('Vui lòng liên hệ Quản Trị Viên qua Hotline 1900 8888 để được cấp lại mật khẩu.')}
                  className="text-[11px] text-amber-600 hover:underline font-semibold cursor-pointer"
                >
                  Quên mật khẩu?
                </button>
              )}
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input 
                type={showPassword ? "text" : "password"} 
                required
                value={passwordInput}
                onChange={(e) => { setPasswordInput(e.target.value); setErrorMsg(''); }}
                placeholder={isRegisterMode ? "Nhập mật khẩu mới..." : "Nhập mật khẩu của bạn..."} 
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
              />
              <button 
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!isRegisterMode && (
            <div className="flex items-center gap-2 pt-0.5">
              <input 
                type="checkbox" 
                id="rememberMe" 
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 text-amber-500 rounded border-slate-300 cursor-pointer"
              />
              <label htmlFor="rememberMe" className="text-slate-600 text-[11px] font-medium cursor-pointer">
                Ghi nhớ phiên đăng nhập trên thiết bị này
              </label>
            </div>
          )}

          {/* Nút Đăng Nhập / Đăng Ký */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2 text-xs disabled:opacity-60 disabled:cursor-wait"
          >
            <span>{isSubmitting ? 'Đang xử lý...' : isRegisterMode ? 'Tạo Tài Khoản Mới' : 'Đăng Nhập'}</span>
            <ArrowRight className="w-4 h-4 stroke-[3]" />
          </button>

          {!targetRoleNotice && (
            <>
              <div className="relative my-3 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200"></div>
                </div>
                <span className="relative bg-white px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Hoặc
                </span>
              </div>

              <a
                href="/api/v1/auth/google/start"
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border-2 border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 py-2.5 px-4 font-bold text-slate-700 transition shadow-xs text-xs group cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0 transition group-hover:scale-110" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.04h3.86c2.26-2.09 3.68-5.17 3.68-9.14z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3.04c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.27v3.13C3.25 21.31 7.31 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.27 14.25c-.25-.72-.38-1.49-.38-2.25s.13-1.53.38-2.25V6.62H1.27C.46 8.24 0 10.06 0 12s.46 3.76 1.27 5.38l4-3.13z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.27 6.62l4 3.13c.95-2.85 3.6-4.96 6.73-4.96z"/>
                </svg>
                <span>Đăng nhập với Google (Nhận mã OTP)</span>
              </a>
            </>
          )}

          {/* Chuyển đổi giữa Đăng Nhập và Đăng Ký */}
          <div className="pt-2 text-center text-slate-500 text-[11px]">
            {isRegisterMode ? (
              <span>
                Đã có tài khoản?{' '}
                <button 
                  type="button" 
                  onClick={() => { setIsRegisterMode(false); setErrorMsg(''); }}
                  className="font-bold text-amber-700 hover:underline cursor-pointer"
                >
                  Đăng nhập ngay
                </button>
              </span>
            ) : (
              <span>
                Chưa có tài khoản trên NextShop?{' '}
                <button 
                  type="button" 
                  onClick={() => { setIsRegisterMode(true); setErrorMsg(''); }}
                  className="font-bold text-amber-700 hover:underline cursor-pointer"
                >
                  Đăng ký tài khoản
                </button>
              </span>
            )}
          </div>

        </form>

        {/* Footer Modal */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3 flex items-center justify-between text-slate-400 text-[11px]">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Bảo mật phiên đăng nhập 256-bit SSL
          </span>
          <button 
            type="button" 
            onClick={onClose}
            className="text-slate-600 hover:text-slate-900 font-bold cursor-pointer"
          >
            Đóng lại
          </button>
        </div>

      </div>
    </div>
  );
};
