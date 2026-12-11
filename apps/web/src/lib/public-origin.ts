import 'server-only';

import { headers } from 'next/headers';

/** Địa chỉ công khai của web (cho sitemap, dữ liệu có cấu trúc): WEB_URL, không đặt thì theo request đang phục vụ. */
export async function publicOrigin(): Promise<string> {
  const configured = process.env.WEB_URL?.replace(/\/+$/, '');
  if (configured) return configured;
  const requestHeaders = await headers();
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host') ?? 'localhost:3000';
  return `${requestHeaders.get('x-forwarded-proto') ?? 'http'}://${host}`;
}
