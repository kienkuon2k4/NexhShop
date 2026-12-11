'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Search, Send } from 'lucide-react';
import { useChat, type ChatConversation } from '@/context/ChatContext';

type Filter = 'ALL' | 'BUYER' | 'SELLER';
const FILTERS: Record<Filter, string> = { ALL: 'Tất cả', BUYER: 'Người mua', SELLER: 'Chủ shop' };
/** Câu mẫu: bấm thì điền vào ô trả lời, chưa gửi. */
const CANNED = [
  'Chào bạn, NextShop có thể giúp gì cho bạn?',
  'Bạn cho NextShop xin mã đơn hàng để kiểm tra nhé.',
  'Hồ sơ mở gian hàng của bạn đã được tiếp nhận, kết quả sẽ hiện ở Kênh người bán.',
  'Vấn đề của bạn đã được xử lý. Cảm ơn bạn đã liên hệ.',
];

/** Hộp thư hỗ trợ: hội thoại của người mua và chủ shop với ban quản trị. */
export function SupportInbox() {
  const { conversations } = useChat();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');

  const words = query.trim().toLowerCase();
  const shown = conversations.filter(item => (filter === 'ALL' || (item.userRole === 'SELLER') === (filter === 'SELLER'))
    && (!words || [item.userName, item.userEmail, item.shopName].some(text => text?.toLowerCase().includes(words))));
  const selected = conversations.find(item => item.id === selectedId);

  return (
    <div className="flex flex-col md:flex-row gap-4 md:h-[600px]">
      <div className="md:w-72 lg:w-80 shrink-0 flex flex-col gap-3 min-h-0">
        <label className="relative">
          <span className="sr-only">Tìm hội thoại</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tên, email hoặc tên shop..." className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-amber-400" />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
        </label>
        <div className="flex gap-1.5" role="group" aria-label="Loại người dùng">
          {(Object.keys(FILTERS) as Filter[]).map(id => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer ${filter === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{FILTERS[id]}</button>
          ))}
        </div>
        <ul className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-64 md:max-h-none">
          {shown.length === 0 && <li className="p-6 text-center text-slate-500">Không có hội thoại nào.</li>}
          {shown.map(item => (
            <li key={item.id}>
              <button type="button" onClick={() => setSelectedId(item.id)} aria-current={item.id === selectedId} className={`w-full p-3 text-left cursor-pointer ${item.id === selectedId ? 'bg-amber-50' : 'hover:bg-slate-50'}`}>
                <span className="flex items-center justify-between gap-2">
                  <strong className="truncate">{item.shopName ?? item.userName}</strong>
                  {item.unreadCountForAdmin > 0 ? <span className="px-1.5 rounded-full bg-rose-600 text-white font-bold text-[10px]">{item.unreadCountForAdmin}</span> : <span className="text-slate-500 text-[10px] shrink-0">{item.lastUpdated}</span>}
                </span>
                <span className="block truncate text-slate-500">{item.messages.at(-1)?.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {selected ? <Thread key={selected.id} conversation={selected} /> : (
        <p className="flex-1 flex items-center justify-center p-8 text-slate-500 border border-slate-200 rounded-xl">Chọn một hội thoại để xem và trả lời.</p>
      )}
    </div>
  );
}

function Thread({ conversation }: { conversation: ChatConversation }) {
  const { replyAsAdmin, markReadByAdmin } = useChat();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const unread = conversation.unreadCountForAdmin > 0;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [conversation.messages.length]);
  useEffect(() => {
    if (unread) void markReadByAdmin(conversation.id);
  }, [unread, conversation.id, markReadByAdmin]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || !text.trim()) return;
    setSending(true);
    // Gửi lỗi thì giữ lại chữ vừa gõ.
    if (await replyAsAdmin(conversation.id, text.trim())) setText('');
    setSending(false);
  };

  return (
    <section aria-label={`Hội thoại với ${conversation.userName}`} className="flex-1 min-w-0 min-h-96 flex flex-col border border-slate-200 rounded-xl overflow-hidden">
      <header className="p-3 border-b border-slate-200">
        <h2 className="font-black">{conversation.userName}</h2>
        <p className="text-slate-500">{[conversation.userEmail, conversation.shopName].filter(Boolean).join(' · ')}</p>
      </header>
      <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
        {conversation.messages.map(message => (message.sender === 'bot'
          ? <p key={message.id} className="text-center text-[11px] text-slate-500">{message.text}</p>
          : (
            <div key={message.id} className={`flex flex-col ${message.sender === 'agent' ? 'items-end' : 'items-start'}`}>
              <p className={`max-w-[75%] px-3 py-2 rounded-2xl whitespace-pre-line break-words ${message.sender === 'agent' ? 'bg-[#273142] text-white' : 'bg-white border border-slate-200'}`}>{message.text}</p>
              <span className="text-[10px] text-slate-500 mt-0.5 px-1">{message.time}</span>
            </div>
          )))}
      </div>
      <div className="p-3 border-t border-slate-200 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {CANNED.map(reply => <button key={reply} type="button" onClick={() => setText(reply)} title={reply} className="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-amber-400 truncate max-w-60 cursor-pointer">{reply}</button>)}
        </div>
        <form onSubmit={send} className="flex gap-2">
          <input value={text} onChange={event => setText(event.target.value)} maxLength={2000} aria-label="Trả lời" placeholder={`Trả lời ${conversation.userName}...`} className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 outline-none focus:border-amber-400" />
          <button type="submit" disabled={sending || !text.trim()} className="px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><Send className="w-4 h-4" /> Gửi</button>
        </form>
      </div>
    </section>
  );
}
