// Đồng bộ giỏ trong trình duyệt với giỏ của tài khoản (API /me/cart), để đổi thiết bị vẫn thấy giỏ cũ.
// Trình duyệt ghi nhớ giỏ của ai và bản cuối server đã biết; phần khác so với bản đó là thay đổi chưa gửi.
import { applyCartChanges, cartLineSchema, diffCarts, type CartChange, type CartDto, type CartLine } from '@nextshop/contracts';

export const CART_SYNC_KEY = 'nextshop:cart:sync:v1';

/** Giỏ trong trình duyệt là của tài khoản `owner`; `lines` là bản cuối server đã biết. */
export type CartSync = { owner: string; lines: CartLine[] };

export type CartStore = {
  readCart: () => CartLine[];
  writeCart: (lines: CartLine[]) => void;
  readSync: () => CartSync | null;
  writeSync: (sync: CartSync | null) => void;
};

export type CartApi = {
  load: () => Promise<CartDto>;
  merge: (lines: CartLine[]) => Promise<CartDto>;
  change: (changes: CartChange[]) => Promise<CartDto>;
};

export function parseSync(raw: string | null): CartSync | null {
  if (!raw) return null;
  try {
    const { owner, lines } = JSON.parse(raw) as Partial<CartSync>;
    if (typeof owner !== 'string' || !owner || !Array.isArray(lines)) return null;
    return { owner, lines: lines.filter(line => cartLineSchema.safeParse(line).success) };
  } catch {
    return null;
  }
}

/** Có thay đổi trong trình duyệt chưa gửi lên tài khoản không. */
export const hasUnsentChanges = (store: CartStore, userId: string) => {
  const sync = store.readSync();
  return sync?.owner !== userId || diffCarts(sync.lines, store.readCart()).length > 0;
};

/**
 * Đồng bộ một lượt cho người dùng `userId` (null: khách).
 * - Khách: giỏ chỉ nằm trong trình duyệt. Giỏ còn lại của tài khoản vừa đăng xuất thì xóa (đã lưu ở tài khoản đó).
 * - Vừa đăng nhập: gộp giỏ khách vào giỏ tài khoản.
 * - Đang đăng nhập: gửi các thay đổi chưa gửi, hoặc tải bản mới nhất (thiết bị khác có thể vừa đổi).
 */
export async function syncCart(userId: string | null, store: CartStore, api: CartApi): Promise<void> {
  const sync = store.readSync();
  if (!userId) {
    if (sync) {
      store.writeSync(null);
      store.writeCart([]);
    }
    return;
  }

  // Trình duyệt đang giữ giỏ của tài khoản khác (đăng nhập tài khoản mới mà chưa đăng xuất): không gộp nhầm.
  if (sync && sync.owner !== userId) {
    store.writeSync(null);
    store.writeCart([]);
    const { lines } = await api.load();
    finish([], lines);
    return;
  }

  const sent = store.readCart();
  const changes = sync ? diffCarts(sync.lines, sent) : [];
  const { lines } = !sync ? (sent.length ? await api.merge(sent) : await api.load())
    : changes.length ? await api.change(changes) : await api.load();
  finish(sent, lines);

  /** Trong lúc chờ server, người dùng có thể đã đổi giỏ tiếp: giữ các thay đổi đó trên bản server trả về. */
  function finish(before: CartLine[], saved: CartLine[]) {
    const newer = diffCarts(before, store.readCart());
    store.writeSync({ owner: userId!, lines: saved });
    const next = applyCartChanges(saved, newer);
    if (diffCarts(store.readCart(), next).length) store.writeCart(next);
  }
}
