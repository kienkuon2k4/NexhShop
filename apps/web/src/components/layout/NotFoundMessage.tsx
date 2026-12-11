import Link from 'next/link';
import { routes } from '@/components/marketplace/routes';

/** Nội dung trang 404. */
export function NotFoundMessage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center gap-3 p-6">
      <p className="text-5xl font-black text-slate-300">404</p>
      <h1 className="text-xl font-black">Không tìm thấy trang này</h1>
      <p className="text-sm text-slate-600 max-w-md">Đường dẫn có thể bị gõ sai, hoặc trang này không còn nữa.</p>
      <Link href={routes.home()} className="mt-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-500 font-bold text-sm">Về trang chủ</Link>
    </div>
  );
}
