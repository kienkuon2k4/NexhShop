import React from 'react';
import Link from 'next/link';
import { ArrowUp, Bolt, CreditCard, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';
import { NewsletterForm } from './NewsletterForm';

const HIGHLIGHTS = [
  { icon: <Truck className="w-6 h-6 text-amber-400" />, box: 'bg-amber-500/10 border-amber-500/20', title: 'Giao hỏa tốc hoặc tiêu chuẩn', text: 'Chọn cách giao cho từng đơn khi thanh toán.' },
  { icon: <ShieldCheck className="w-6 h-6 text-emerald-400" />, box: 'bg-emerald-500/10 border-emerald-500/20', title: 'Nội dung được kiểm duyệt', text: 'Sản phẩm và đánh giá qua kiểm duyệt của sàn.' },
  { icon: <RotateCcw className="w-6 h-6 text-cyan-400" />, box: 'bg-cyan-500/10 border-cyan-500/20', title: 'Trả hàng, hoàn tiền', text: 'Gửi yêu cầu ngay trong đơn đã nhận.' },
  { icon: <CreditCard className="w-6 h-6 text-rose-400" />, box: 'bg-rose-500/10 border-rose-500/20', title: 'Thanh toán linh hoạt', text: 'Khi nhận hàng, chuyển khoản VietQR hoặc thẻ.' },
];

const COLUMNS = [
  {
    title: 'Hỗ Trợ Khách Hàng',
    links: [
      { label: 'Trung tâm trợ giúp', href: routes.help() },
      { label: 'Hướng dẫn đặt hàng & thanh toán', href: routes.help('dat-hang') },
      { label: 'Giao hàng & phí vận chuyển', href: routes.help('giao-hang') },
      { label: 'Trả hàng & hoàn tiền', href: routes.help('doi-tra') },
      { label: 'Tra cứu đơn hàng', href: routes.buyer('orders') },
    ],
  },
  {
    title: 'Hợp Tác Bán Hàng',
    links: [
      { label: 'Hướng dẫn mở gian hàng', href: routes.help('ban-hang') },
      { label: 'Kênh Người Bán', href: routes.seller() },
      { label: 'Quy chế hoạt động sàn', href: routes.help('quy-che') },
    ],
  },
];

const PAYMENT_METHODS = ['COD', 'VietQR', 'Thẻ ngân hàng'];

export function Footer() {
  return (
    <footer className="mt-auto bg-[#1a222e] text-slate-300 text-xs">
      <div className="border-b border-slate-800 bg-[#222b3a] py-6 px-4 md:px-6">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {HIGHLIGHTS.map(item => (
            <div key={item.title} className="flex items-center gap-3.5">
              <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${item.box}`}>{item.icon}</div>
              <div>
                <h4 className="font-bold text-white text-sm">{item.title}</h4>
                <p className="text-slate-400 text-[11px] mt-0.5">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <a
        href="#top"
        className="w-full bg-[#273142] hover:bg-slate-700 text-center py-2.5 font-bold text-slate-200 transition border-b border-slate-700/60 flex items-center justify-center gap-1.5"
      >
        <ArrowUp className="w-4 h-4 text-amber-400" />
        <span>Quay lại đầu trang NextShop</span>
      </a>

      <div className="max-w-[1440px] mx-auto px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-4 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-400 to-orange-500 flex items-center justify-center">
              <Bolt className="w-4 h-4 fill-slate-950 text-slate-950" />
            </div>
            <span className="text-xl font-black text-white">next<span className="text-amber-400">shop</span></span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Sàn mua sắm trực tuyến nhiều gian hàng: gia dụng, thời trang, điện tử và phụ kiện.
          </p>
          <NewsletterForm />
        </div>

        {COLUMNS.map(column => (
          <nav key={column.title} aria-label={column.title} className="md:col-span-3 space-y-2.5">
            <h4 className="font-bold text-white text-sm mb-3 border-l-2 border-amber-400 pl-2.5">{column.title}</h4>
            {column.links.map(link => (
              <p key={link.href}><Link href={link.href} className="text-slate-400 hover:text-white transition">{link.label}</Link></p>
            ))}
          </nav>
        ))}

        <div className="md:col-span-2">
          <h4 className="font-bold text-white text-sm mb-3 border-l-2 border-amber-400 pl-2.5">Thanh Toán</h4>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map(method => (
              <span key={method} className="px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 font-bold">{method}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-[#121820] py-5 px-4 border-t border-slate-800/80 text-center text-slate-400 text-[11px]">
        &copy; 2026 NextShop. Cần hỗ trợ? Nhắn tin cho NextCare ở góc phải màn hình hoặc xem{' '}
        <Link href={routes.help()} className="underline hover:text-white">Trung tâm trợ giúp</Link>.
      </div>
    </footer>
  );
}
