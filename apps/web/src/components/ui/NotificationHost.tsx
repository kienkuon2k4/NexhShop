'use client';

import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import {
  dismissNotice, getDialog, getNotices, holdNotice, subscribeNotices, type DialogState, type Notice, type NoticeTone,
} from '@/lib/notify';

const NONE: readonly Notice[] = [];
const ICONS: Record<NoticeTone, React.ReactNode> = {
  success: <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />,
  info: <Info className="w-5 h-5 text-sky-400 shrink-0" />,
  error: <TriangleAlert className="w-5 h-5 text-rose-400 shrink-0" />,
};

/** Nơi hiển thị mọi thông báo và hộp thoại xác nhận của trang (xem lib/notify.ts). */
export function NotificationHost() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices, () => NONE);
  const dialog = useSyncExternalStore(subscribeNotices, getDialog, () => null);
  const ref = useRef<HTMLDivElement>(null);
  // Thông báo mới thì mở lại khung dạng popover: popover mở sau cùng nằm trên cả hộp thoại <dialog> đang mở.
  const latest = notices.at(-1)?.id;
  useEffect(() => {
    const element = ref.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (latest !== undefined) element.showPopover();
  }, [latest]);
  return (
    <>
      <div
        ref={ref}
        popover="manual"
        className="fixed inset-x-0 top-auto bottom-4 z-[90] w-auto bg-transparent overflow-visible flex flex-col items-center gap-2 px-4 pointer-events-none"
      >
        {notices.map(notice => <NoticeCard key={notice.id} notice={notice} />)}
      </div>
      {dialog && <Dialog key={dialog.id} dialog={dialog} />}
    </>
  );
}

function NoticeCard({ notice }: { notice: Notice }) {
  const hold = (value: boolean) => () => holdNotice(notice.id, value);
  return (
    <div
      role={notice.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={hold(true)}
      onMouseLeave={hold(false)}
      onFocus={hold(true)}
      onBlur={hold(false)}
      className="pointer-events-auto w-full max-w-md bg-slate-900 text-white rounded-2xl shadow-2xl p-3.5 flex items-center gap-3 text-xs"
    >
      {ICONS[notice.tone]}
      <span className="flex-1 font-semibold break-words whitespace-pre-line">{notice.message}</span>
      {notice.link && (
        <Link
          href={notice.link.href}
          onClick={() => dismissNotice(notice.id)}
          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold shrink-0"
        >
          {notice.link.label}
        </Link>
      )}
      <button type="button" onClick={() => dismissNotice(notice.id)} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Đóng thông báo">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function Dialog({ dialog }: { dialog: DialogState }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [value, setValue] = useState('');
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const isPrompt = dialog.kind === 'prompt';
  const invalid = isPrompt && !!dialog.required && !value.trim();
  const cancel = () => (dialog.kind === 'prompt' ? dialog.resolve(null) : dialog.resolve(false));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid) return;
    if (dialog.kind === 'prompt') dialog.resolve(value.trim());
    else dialog.resolve(true);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); cancel(); }}
      onClick={event => { if (event.target === ref.current) cancel(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl p-0 bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
    >
      <form onSubmit={submit} className="p-5 space-y-4 text-xs">
        <div className="space-y-1.5">
          <h2 id={titleId} className="text-sm font-black">{dialog.title}</h2>
          {dialog.message && <p className="text-slate-600 leading-relaxed whitespace-pre-line">{dialog.message}</p>}
        </div>
        {isPrompt && (
          <label className="block space-y-1.5">
            <span className="font-bold text-slate-700">{dialog.label}</span>
            <textarea
              autoFocus
              rows={3}
              value={value}
              maxLength={dialog.maxLength ?? 500}
              onChange={event => setValue(event.target.value)}
              placeholder={dialog.placeholder}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-amber-400"
            />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={cancel} autoFocus={!isPrompt && dialog.danger}
            className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer">
            {dialog.cancelLabel ?? 'Đóng'}
          </button>
          <button type="submit" disabled={invalid} autoFocus={!isPrompt && !dialog.danger}
            className={`px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              dialog.danger ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-amber-400 hover:bg-amber-300 text-slate-950'}`}>
            {dialog.confirmLabel ?? 'Đồng ý'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
