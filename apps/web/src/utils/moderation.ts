import type { Product } from '@/types';

export type SubmissionResult = 'published' | 'pending' | 'failed';

export function productContent(product: Product) {
  return {
    text: [
      product.title, product.brand, product.fullDescription, ...product.bulletPoints,
      ...(product.specifications ?? []).flatMap(({ label, value }) => [label, value]),
      ...(product.variants ? [product.variants.name, ...product.variants.options.map(option => option.label)] : []),
    ].filter(Boolean).join('\n'),
    images: [...new Set([product.image, ...(product.gallery ?? [])])]
      .filter((image): image is string => Boolean(image)),
  };
}

export async function checkContent(content: { text: string; images: string[] }) {
  const response = await fetch('/api/moderation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(content),
  });
  const result = await response.json();
  if (!response.ok || typeof result.flagged !== 'boolean' || !Array.isArray(result.categories)) {
    throw new Error(result.error ?? 'Không nhận được kết quả kiểm duyệt.');
  }
  return result as { flagged: boolean; categories: string[] };
}
