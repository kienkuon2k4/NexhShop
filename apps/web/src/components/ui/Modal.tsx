'use client';

import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Hộp thoại nội dung dùng <dialog> của trình duyệt: con trỏ bàn phím ở trong hộp, bấm Esc để đóng.
 * `closeOnOutsideClick`: hộp chỉ để xem; hộp có form thì không bật, để bấm nhầm ra ngoài không mất chữ đang gõ.
 */
export function Modal({ title, icon, onClose, children, footer, className = 'max-w-lg', closeOnOutsideClick = false }: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  closeOnOutsideClick?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onMouseDown={event => { if (closeOnOutsideClick && event.target === ref.current) onClose(); }}
      className={`m-auto w-[calc(100%-1.5rem)] ${className} max-h-[90vh] rounded-2xl p-0 bg-white text-slate-900 text-xs text-left shadow-2xl backdrop:bg-slate-950/60`}
    >
      <div className="flex flex-col max-h-[90vh]">
        <header className="bg-[#273142] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <h2 id={titleId} className="font-black text-sm flex items-center gap-2 min-w-0">
            {icon}
            <span className="truncate">{title}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="p-4 sm:p-5 overflow-y-auto flex-1">{children}</div>
        {footer && <footer className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2 shrink-0">{footer}</footer>}
      </div>
    </dialog>
  );
}
