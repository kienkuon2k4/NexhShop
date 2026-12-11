'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Headphones, Send, X } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes, type HelpTopic } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { useChat, type ChatMessage } from '@/context/ChatContext';

const TOPICS: { topic: HelpTopic; label: string }[] = [
  { topic: 'dat-hang', label: 'Đặt hàng, thanh toán' },
  { topic: 'giao-hang', label: 'Giao hàng' },
  { topic: 'doi-tra', label: 'Đổi trả, hoàn tiền' },
  { topic: 'ban-hang', label: 'Bán hàng' },
];

/** Khung chat với quản trị viên sàn, ở góc dưới bên phải. */
export function SupportPopup() {
  const { shopPopup } = useChat();
  const [open, setOpen] = useState(false);
  // Khung chat với shop đang mở ở cùng góc.
  if (shopPopup) return null;
  return (
    <div className="fixed bottom-3 sm:bottom-5 right-3 sm:right-5 z-50 text-xs">
      {open ? <ChatBox onClose={() => setOpen(false)} /> : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 pl-2 pr-2 sm:pr-4 py-2 rounded-full bg-[#273142] hover:bg-[#1f2735] text-white font-bold shadow-xl border border-slate-600 cursor-pointer"
        >
          <span className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center"><Headphones className="w-4 h-4" /></span>
          <span className="sr-only sm:not-sr-only">Hỗ trợ</span>
        </button>
      )}
    </div>
  );
}

function ChatBox({ onClose }: { onClose: () => void }) {
  const { currentUser } = useAuth();
  const { openLogin } = useMarketplace();
  const { myMessages, sendMessage } = useChat();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [myMessages.length]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || !text.trim()) return;
    setSending(true);
    // Gửi lỗi thì giữ lại chữ vừa gõ.
    if (await sendMessage(text.trim())) setText('');
    setSending(false);
  };

  return (
    <section aria-label="Hỗ trợ" className="w-[calc(100vw-24px)] sm:w-[380px] h-[520px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
      <header className="bg-[#273142] text-white px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-sm">Hỗ trợ NextShop</h2>
          <p className="text-[11px] text-slate-300">Nhắn cho quản trị viên, câu trả lời hiện ngay tại đây.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng khung hỗ trợ" className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
        <div className="space-y-1.5">
          <p className="text-slate-600">Câu trả lời có sẵn:</p>
          <div className="flex flex-wrap gap-1.5">
            {TOPICS.map(({ topic, label }) => (
              <Link key={topic} href={routes.help(topic)} onClick={onClose} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-amber-400 font-semibold text-slate-700">{label}</Link>
            ))}
          </div>
        </div>
        {myMessages.map(message => <Message key={message.id} message={message} />)}
        <div ref={endRef} />
      </div>

      {currentUser ? (
        <form onSubmit={send} className="p-3 border-t border-slate-200 flex items-center gap-2">
          <input value={text} onChange={event => setText(event.target.value)} maxLength={2000} placeholder="Bạn cần hỗ trợ gì?" aria-label="Tin nhắn"
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 outline-none focus:border-amber-400" />
          <button type="submit" disabled={sending || !text.trim()} aria-label="Gửi" className="w-10 h-10 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0">
            <Send className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <div className="p-3 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-slate-600">Đăng nhập để nhắn tin.</span>
          <button type="button" onClick={() => openLogin('Đăng nhập để nhắn cho quản trị viên.')} className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer">Đăng nhập</button>
        </div>
      )}
    </section>
  );
}

function Message({ message }: { message: ChatMessage }) {
  if (message.sender === 'bot') return <p className="text-center text-[11px] text-slate-500 whitespace-pre-line">{message.text}</p>;
  const mine = message.sender === 'user';
  return (
    <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
      <p className={`max-w-[85%] px-3 py-2 rounded-2xl whitespace-pre-line break-words ${mine ? 'bg-amber-400 text-slate-950' : 'bg-white border border-slate-200 text-slate-900'}`}>{message.text}</p>
      <span className="text-[10px] text-slate-500 mt-0.5 px-1">{mine ? message.time : `Quản trị viên · ${message.time}`}</span>
    </div>
  );
}
