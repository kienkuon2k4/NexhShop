'use client';

import { useEffect, useState } from 'react';
import { areaSlug } from '@/utils/areas';

/** Các phường/xã của tỉnh `province` (tên trong danh mục); null khi chưa chọn tỉnh, đang tải hoặc không tải được. */
export function useWards(province: string | undefined): string[] | null {
  const [loaded, setLoaded] = useState<{ province: string; wards: string[] } | null>(null);
  useEffect(() => {
    if (!province) return;
    let active = true;
    fetch(`/dia-gioi/${areaSlug(province)}.json`)
      .then(response => (response.ok ? response.json() as Promise<string[]> : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then(wards => { if (active) setLoaded({ province, wards }); })
      // Chỉ mất danh sách chọn, vẫn gõ tay được.
      .catch(error => console.warn('Không tải được danh mục phường xã:', error));
    return () => { active = false; };
  }, [province]);
  return province && loaded?.province === province ? loaded.wards : null;
}
