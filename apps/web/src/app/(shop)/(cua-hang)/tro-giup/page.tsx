import type { Metadata } from 'next';
import Link from 'next/link';
import { HELP_ARTICLES } from '@/components/help/topics';
import { HELP_TOPICS, routes } from '@/components/marketplace/routes';

export const metadata: Metadata = {
  title: 'Trung tâm trợ giúp',
  description: 'Hướng dẫn đặt hàng, giao hàng, trả hàng và bán hàng trên NextShop.',
  alternates: { canonical: routes.help() },
};

export default function HelpPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <h1 className="text-2xl font-black">Trung tâm trợ giúp</h1>
      <ul className="grid sm:grid-cols-2 gap-4">
        {HELP_TOPICS.map(topic => (
          <li key={topic}>
            <Link href={routes.help(topic)} className="block h-full bg-white border border-slate-200 rounded-xl p-5 hover:border-amber-400 transition">
              <h2 className="font-extrabold">{HELP_ARTICLES[topic].title}</h2>
              <p className="mt-1 text-sm text-slate-600">{HELP_ARTICLES[topic].summary}</p>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-slate-600">Chưa thấy câu trả lời? Mở khung chat hỗ trợ ở góc dưới màn hình.</p>
    </div>
  );
}
