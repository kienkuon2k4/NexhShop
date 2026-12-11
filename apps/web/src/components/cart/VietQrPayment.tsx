'use client';

import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import type { CheckoutDto, PaymentDto } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { formatVND } from '@/utils/format';

type Props = {
  checkoutId: string;
  /** Ordering đã ghi nhận thanh toán (đơn chuyển sang chờ shop xác nhận). */
  onPaid: () => void;
};

/**
 * Mã VietQR của lần đặt hàng (service payment). Hỏi lại mỗi 3 giây: thông tin chuyển khoản sẵn sàng sau vài trăm ms,
 * và đơn được xác nhận tự động khi ngân hàng báo nhận tiền.
 */
export default function VietQrPayment({ checkoutId, onPaid }: Props) {
  const [payment, setPayment] = useState<PaymentDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  // Nơi gọi thường truyền hàm mới mỗi lần render: giữ bản mới nhất mà không khởi động lại vòng hỏi.
  const paidRef = useRef(onPaid);
  useEffect(() => {
    paidRef.current = onPaid;
  });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const { payment: latest } = await coreApi<{ payment: PaymentDto }>(`/payments/checkouts/${encodeURIComponent(checkoutId)}`);
        if (stopped) return;
        setPayment(latest);
        setError(null);
        if (latest.status === 'PAID') {
          const { checkout } = await coreApi<{ checkout: CheckoutDto }>(`/me/checkouts/${encodeURIComponent(checkoutId)}`);
          if (checkout.orders.every(order => order.paidAt)) {
            paidRef.current();
            return;
          }
        }
        if (latest.status === 'EXPIRED' || latest.status === 'REFUND_REQUIRED') return;
      } catch (caught) {
        // 404: service payment chưa tạo xong thông tin chuyển khoản; lỗi khác thì báo và thử lại.
        if (!(caught instanceof CoreApiError && caught.status === 404) && !stopped) {
          setError(caught instanceof Error ? caught.message : 'Không tải được thông tin thanh toán.');
        }
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [checkoutId]);

  const simulate = async () => {
    setSimulating(true);
    try {
      const { payment: latest } = await coreApi<{ payment: PaymentDto }>(
        `/payments/sandbox/checkouts/${encodeURIComponent(checkoutId)}/pay`, { method: 'POST' });
      setPayment(latest);
    } catch (caught) {
      notify.error(caught, 'Không giả lập được chuyển khoản.');
    } finally {
      setSimulating(false);
    }
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify.success(`Đã sao chép ${label}.`, { key: 'copy' });
    } catch {
      // Trình duyệt không cho ghi clipboard (trang không chạy HTTPS...).
      notify.info(`Không sao chép được, hãy chép tay ${label}: ${value}`, { key: 'copy' });
    }
  };

  return (
    <div className="bg-gradient-to-br from-sky-50 to-blue-50 border border-sky-200 rounded-2xl p-4 text-center space-y-3">
      <div className="flex items-center justify-center gap-2 text-sky-900 font-extrabold text-sm">
        <QrCode className="w-5 h-5 text-sky-600" />
        <span>Quét mã VietQR để thanh toán</span>
      </div>
      {!payment ? (
        <p className="text-xs text-slate-600">{error ?? 'Đang tạo mã thanh toán...'}</p>
      ) : (
        <>
          <div className="w-48 h-48 bg-white p-2 rounded-2xl border-2 border-sky-300 mx-auto shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={payment.qrImageUrl} alt="Mã QR chuyển khoản VietQR" className="w-full h-full object-contain" />
          </div>
          <div className="text-xs text-slate-700 space-y-1.5 text-left max-w-sm mx-auto">
            <p className="flex justify-between gap-2">
              <span className="text-slate-500">Số tài khoản</span>
              <button type="button" onClick={() => copy(payment.accountNumber, 'số tài khoản')} className="font-mono font-black text-sky-800 cursor-pointer">
                {payment.accountNumber}
              </button>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-slate-500">Chủ tài khoản</span><strong className="uppercase">{payment.accountName}</strong>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-slate-500">Số tiền</span>
              <strong className="text-rose-600 font-black">{formatVND(payment.amount - payment.amountPaid)}</strong>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-slate-500">Nội dung (bắt buộc)</span>
              <button type="button" onClick={() => copy(payment.description, 'nội dung')} className="font-mono font-black bg-white px-2 rounded border border-slate-200 cursor-pointer">
                {payment.description}
              </button>
            </p>
            <p className="text-[11px] text-slate-500">
              Hạn thanh toán: {new Date(payment.dueAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.
              Đơn được xác nhận tự động khi ngân hàng báo nhận đủ tiền.
            </p>
          </div>
          {payment.status === 'PAID' && <p className="text-xs font-bold text-emerald-700">✓ Đã nhận tiền, đang xác nhận đơn...</p>}
          {payment.status === 'EXPIRED' && <p className="text-xs font-bold text-rose-700">Đã quá hạn thanh toán, đơn hàng bị hủy.</p>}
          {payment.status === 'REFUND_REQUIRED' && (
            <p className="text-xs font-bold text-amber-800">Tiền về sau khi đơn đã hủy. Sàn sẽ liên hệ để hoàn tiền.</p>
          )}
          {payment.checkoutUrl && payment.status === 'PENDING' && (
            <a href={payment.checkoutUrl} target="_blank" rel="noreferrer" className="inline-block text-xs font-bold text-sky-700 underline">
              Mở trang thanh toán payOS
            </a>
          )}
          {payment.sandbox && payment.status === 'PENDING' && (
            <button
              type="button"
              disabled={simulating}
              onClick={simulate}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-60"
            >
              {simulating ? 'Đang chuyển khoản...' : 'Giả lập chuyển khoản (môi trường thử)'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
