'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Check, Copy, ArrowRight, RefreshCw, Sparkles, Mail } from 'lucide-react';
import { CoreApiError, coreApi } from '@/lib/core-api';

const START_URL = '/api/v1/auth/google/start';

type Challenge = { email: string; devCode: string | null };

/**
 * Mã OTP đang chờ xác minh gắn với cookie httpOnly của core; form hỏi core email nhận mã
 * (và mã hiển thị sẵn, chỉ khi môi trường dev không gửi email được).
 */
export function GoogleOtpForm() {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [success, setSuccess] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let active = true;
    coreApi<{ challenge: Challenge | null }>('/auth/google/challenge')
      .then(result => {
        if (!active) return;
        if (result.challenge) setChallenge(result.challenge);
        else {
          setExpired(true);
          setMessage('Phiên xác minh đã hết hạn. Vui lòng tạo mã OTP mới.');
        }
      })
      .catch(error => { if (active) setMessage(error instanceof Error ? error.message : 'Không tải được phiên xác minh.'); });
    return () => { active = false; };
  }, []);

  const email = challenge?.email ?? '';
  const initialCode = challenge?.devCode ?? '';

  // Xử lý sao chép mã OTP
  const handleCopyCode = () => {
    if (initialCode) {
      navigator.clipboard.writeText(initialCode).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  };

  // Tự động điền mã OTP
  const handleAutoFill = () => {
    if (initialCode) {
      setCode(initialCode);
      setMessage('');
    }
  };

  // Xác minh mã OTP
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setMessage('Vui lòng nhập đầy đủ 6 chữ số OTP.');
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      await coreApi('/auth/google/verify', { method: 'POST', body: { code } });
      setSuccess(true);
      setTimeout(() => window.location.replace('/'), 800);
    } catch (error) {
      if (error instanceof CoreApiError) {
        // Hết hạn / đã dùng (410) hoặc khóa do sai nhiều lần (429): phải tạo mã mới.
        setExpired(error.status === 410 || error.status === 429);
        setMessage(error.message);
      } else {
        setMessage('Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại mạng.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Banner thông tin Email nhận mã */}
      {email && (
        <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-700">
          <Mail className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Mã OTP gửi đến tài khoản: <strong className="text-slate-900 font-bold">{email}</strong></span>
        </div>
      )}

      {/* Hộp hiển thị mã OTP đã sinh / lấy được */}
      {initialCode && (
        <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 rounded-2xl p-4 shadow-sm animate-in fade-in duration-300">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-bold text-amber-950 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Mã OTP Google xác minh của bạn:
            </span>
            <span className="text-[10px] font-bold bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full">
              Hiệu lực 5 phút
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 bg-white p-2.5 rounded-xl border border-amber-200 shadow-inner">
            <div className="font-mono text-2xl font-black tracking-[0.25em] text-amber-700 pl-2 select-all">
              {initialCode}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition"
                title="Sao chép mã"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Đã chép' : 'Chép'}</span>
              </button>
              <button
                type="button"
                onClick={handleAutoFill}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer transition shadow-xs"
              >
                <span>Tự điền</span>
              </button>
            </div>
          </div>
          <p className="text-[11px] text-amber-900/80 mt-2 leading-relaxed">
            💡 Bạn có thể nhấp <strong>Tự điền</strong> hoặc nhập tay 6 số bên dưới để hoàn tất đăng nhập.
          </p>
        </div>
      )}

      {/* Thông báo thành công */}
      {success && (
        <div className="p-3.5 bg-emerald-600 text-white font-bold text-xs rounded-2xl flex items-center gap-2 animate-in fade-in">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Xác minh thành công! Đang chuyển hướng về trang chủ NextShop...</span>
        </div>
      )}

      {/* Form nhập OTP */}
      <form className="space-y-4" onSubmit={verify}>
        <div>
          <label htmlFor="google-otp" className="block text-xs font-bold text-slate-700 mb-1.5">
            Nhập mã xác minh 6 chữ số *
          </label>
          <input
            id="google-otp"
            className="w-full text-center tracking-[0.4em] font-mono font-black text-2xl py-3 px-4 rounded-2xl border-2 border-slate-300 focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 outline-none transition bg-slate-50 focus:bg-white text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:font-normal"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="Nhập 6 số OTP..."
            value={code}
            onChange={event => {
              setCode(event.target.value.replace(/\D/g, ''));
              setMessage('');
            }}
            disabled={busy || expired || success}
            required
            autoFocus
          />
        </div>

        {message && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold leading-relaxed">
            {message}
          </div>
        )}

        <button
          type="submit"
          className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs transition cursor-pointer shadow-md flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          disabled={busy || expired || code.length !== 6 || success}
        >
          {busy ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Đang kiểm tra OTP…</span>
            </>
          ) : (
            <>
              <span>Xác Minh & Đăng Nhập</span>
              <ArrowRight className="w-4 h-4 stroke-[3]" />
            </>
          )}
        </button>

        {expired && (
          <a
            href={START_URL}
            className="w-full py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center gap-1.5 transition text-center"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tạo mã OTP mới</span>
          </a>
        )}
      </form>
    </div>
  );
}
