import { NEWSLETTER_TOKEN_PATTERN } from '@nextshop/contracts';

export type NewsletterLinkAction = { kind: 'confirm' | 'unsubscribe'; token: string } | { kind: 'invalid' };

/** Đọc phần `#confirm=<token>` hoặc `#unsubscribe=<token>` của link trong email nhận tin. */
export function parseNewsletterHash(hash: string): NewsletterLinkAction {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  for (const kind of ['confirm', 'unsubscribe'] as const) {
    const token = params.get(kind);
    if (token && NEWSLETTER_TOKEN_PATTERN.test(token)) return { kind, token };
  }
  return { kind: 'invalid' };
}
