import type { Metadata } from 'next';
import { NotFoundMessage } from '@/components/layout/NotFoundMessage';

export const metadata: Metadata = { title: 'Không tìm thấy trang' };

// Đường dẫn không có trang nào (kèm mã 404).
export default function NotFound() {
  return <main className="flex-1"><NotFoundMessage /></main>;
}
