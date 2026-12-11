'use client';

import { useCallback, useState } from 'react';
import Image from 'next/image';
import { Briefcase, Footprints, Headphones, ImageOff, Utensils } from 'lucide-react';
import { isResizable } from '@/lib/image-source';

const ICONS = { giadung: Utensils, thoitrang: Footprints, dientu: Headphones, phukien: Briefcase };

/**
 * Ảnh sản phẩm phủ kín khung cha (khung cha phải có `position: relative` và chiều cao), tự chọn cỡ theo `sizes`.
 * Sản phẩm không có ảnh, hoặc ảnh hỏng, thì hiện biểu tượng ngành hàng.
 */
export function ProductImage({ src, alt, sizes, category, className = '', eager = false }: {
  src?: string;
  alt: string;
  sizes: string;
  category?: string;
  className?: string;
  /** Ảnh chính nằm ngay đầu trang: tải ngay thay vì chờ cuộn tới. */
  eager?: boolean;
}) {
  // Nhớ theo src: đổi sang ảnh khác thì thử tải lại.
  const [broken, setBroken] = useState<string>();
  // Ảnh dựng sẵn ở server có thể hỏng trước khi React gắn onError: kiểm tra lại lúc gắn vào trang.
  const ref = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth === 0 && image.currentSrc) setBroken(src);
  }, [src]);

  if (!src || broken === src) {
    const Icon = ICONS[category as keyof typeof ICONS] ?? ImageOff;
    return (
      <span role="img" aria-label={alt} className="absolute inset-0 flex items-center justify-center text-slate-300">
        <Icon className="w-1/3 h-1/3" />
      </span>
    );
  }
  return (
    <Image
      ref={ref}
      onError={() => setBroken(src)}
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      unoptimized={!isResizable(src)}
      className={`object-cover ${className}`}
      {...(eager ? { loading: 'eager', fetchPriority: 'high' } as const : {})}
    />
  );
}
