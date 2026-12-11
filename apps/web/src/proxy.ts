import { NextResponse, type NextRequest } from 'next/server';
import { HELP_TOPICS, pick } from '@/components/marketplace/routes';
import { gatewayUrl } from '@/lib/gateway-url';

// Trang dựng theo kiểu truyền dần đã gửi mã 200 trước khi biết sản phẩm hay gian hàng có tồn tại không. Muốn trả 404 thật
// (Google bỏ trang khỏi kết quả tìm kiếm, link hỏng báo đúng lỗi) thì phải hỏi trước khi dựng trang.
export const config = { matcher: ['/san-pham/:slug', '/gian-hang/:id', '/tro-giup/:topic'] };

const TIMEOUT_MS = 2_000;

async function isMissing({ nextUrl, headers }: NextRequest): Promise<boolean> {
  const [, section, value] = nextUrl.pathname.split('/');
  if (section === 'tro-giup') return !pick(HELP_TOPICS, value);
  const forwardedFor = headers.get('x-forwarded-for');
  // `value` vẫn ở dạng đã mã hóa của URL.
  const resource = section === 'gian-hang' ? 'shops' : 'catalog/products/by-slug';
  const response = await fetch(`${gatewayUrl()}/${resource}/${value}`, {
    method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : undefined,
  });
  return response.status === 404 || response.status === 400;
}

export async function proxy(request: NextRequest) {
  // Chuyển trang trong web và tải trước (fetch): trang tự hiện "không tìm thấy", mã trạng thái không ai đọc.
  if (request.headers.get('sec-fetch-dest') === 'empty') return NextResponse.next();
  // Không hỏi được thì cứ để trang tự tải.
  const missing = await isMissing(request).catch(() => false);
  // Đường dẫn không có trang nào: Next trả app/not-found.tsx kèm mã 404.
  return missing ? NextResponse.rewrite(new URL('/khong-tim-thay', request.url)) : NextResponse.next();
}
