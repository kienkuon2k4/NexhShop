'use client';

import React, { useState } from 'react';
import { Star, Trash2, Upload } from 'lucide-react';
import { MEDIA_CONTENT_TYPES } from '@nextshop/contracts';
import { inputClass } from '@/components/ui/Field';
import { ProductImage } from '@/components/ui/ProductImage';
import { uploadProductImage } from '@/lib/media';
import { notify } from '@/lib/notify';
import { MAX_IMAGES } from '@/utils/product-form';

/** Ảnh sản phẩm: tải từ máy hoặc dán link; ảnh đầu tiên là ảnh bìa. `uploading`: số ảnh đang tải lên. */
export function ProductImagesField({ images, onChange, uploading, onUploading }: {
  images: string[];
  onChange: (update: (images: string[]) => string[]) => void;
  uploading: number;
  onUploading: (delta: number) => void;
}) {
  const [url, setUrl] = useState('');
  const room = MAX_IMAGES - images.length - uploading;

  const upload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > room) notify.info(`Chỉ thêm được ${room} ảnh nữa (tối đa ${MAX_IMAGES} ảnh).`);
    const accepted = files.slice(0, Math.max(0, room));
    onUploading(accepted.length);
    for (const file of accepted) {
      uploadProductImage(file)
        .then(image => onChange(current => [...current, image.url]))
        .catch(error => notify.error(error, 'Không tải được ảnh. Vui lòng thử lại.'))
        .finally(() => onUploading(-1));
    }
  };
  const addUrl = () => {
    const value = url.trim();
    if (!/^https?:\/\/\S+$/i.test(value)) return notify.error('Link ảnh phải bắt đầu bằng http:// hoặc https://.');
    onChange(current => (current.includes(value) ? current : [...current, value]));
    setUrl('');
  };

  return (
    <fieldset className="space-y-2 border border-slate-200 p-3.5 rounded-2xl bg-slate-50/70">
      <legend className="sr-only">Ảnh sản phẩm</legend>
      <p className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-700">Ảnh sản phẩm ({images.length}/{MAX_IMAGES})</span>
        <span className="text-[11px] text-slate-500">Ảnh đầu tiên là ảnh bìa</span>
      </p>

      {images.length > 0 && (
        <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
          {images.map((image, index) => (
            <li key={image} className="relative rounded-xl overflow-hidden border border-slate-200 bg-white aspect-square">
              <ProductImage src={image} alt={`Ảnh ${index + 1}`} sizes="120px" />
              {index === 0 && <span className="absolute top-1 left-1 bg-amber-400 text-slate-950 font-black text-[9px] px-1.5 py-0.5 rounded">Ảnh bìa</span>}
              <span className="absolute bottom-1 right-1 flex gap-1">
                {index > 0 && (
                  <button type="button" onClick={() => onChange(current => [image, ...current.filter(item => item !== image)])}
                    aria-label={`Đặt ảnh ${index + 1} làm ảnh bìa`} title="Đặt làm ảnh bìa"
                    className="p-1.5 rounded-lg bg-white/90 hover:bg-amber-300 text-slate-800 shadow cursor-pointer">
                    <Star className="w-3 h-3" />
                  </button>
                )}
                <button type="button" onClick={() => onChange(current => current.filter(item => item !== image))}
                  aria-label={`Bỏ ảnh ${index + 1}`} title="Bỏ ảnh này"
                  className="p-1.5 rounded-lg bg-white/90 hover:bg-rose-600 hover:text-white text-slate-800 shadow cursor-pointer">
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <label className={`flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold shrink-0 ${room > 0 ? 'hover:bg-slate-100 cursor-pointer' : 'opacity-50'}`}>
          <Upload className="w-3.5 h-3.5 text-amber-600" />
          <span role="status">{uploading > 0 ? `Đang tải ${uploading} ảnh...` : 'Tải ảnh từ máy tính'}</span>
          <input type="file" accept={MEDIA_CONTENT_TYPES.join(',')} multiple disabled={room <= 0} onChange={upload} className="sr-only" />
        </label>
        <div className="flex-1 flex gap-1.5 min-w-0">
          <input
            type="url"
            value={url}
            onChange={event => setUrl(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addUrl(); } }}
            placeholder="Hoặc dán link ảnh..."
            aria-label="Link ảnh"
            className={`${inputClass} min-w-0`}
          />
          <button type="button" onClick={addUrl} disabled={!url.trim() || room <= 0} className="px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold cursor-pointer shrink-0">
            Thêm
          </button>
        </div>
      </div>
    </fieldset>
  );
}
