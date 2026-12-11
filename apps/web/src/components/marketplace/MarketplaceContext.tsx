'use client';

import React, { createContext, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { effectiveUnitPrice, variantStock } from '@nextshop/contracts';
import { BecomeSellerModal } from '@/components/auth/BecomeSellerModal';
import { LoginModal } from '@/components/auth/LoginModal';
import { useAuth } from '@/context/AuthContext';
import { notify } from '@/lib/notify';
import { defaultVariant, isAvailable } from '@/lib/product';
import { useCartSync } from '@/lib/use-cart-sync';
import { useProducts } from '@/lib/use-products';
import { useWishlist } from '@/lib/use-wishlist';
import type { Product, User } from '@/types';
import {
  MAX_CART_LINES, addLine, getCartSnapshot, getServerCartSnapshot, removeLine, resolveCart, setLineQuantity, setLineVariant,
  subscribeCart, writeCart, type LineRef,
} from '@/utils/cart-storage';
import { shorten } from '@/utils/format';
import { routes, type BuyerTab } from './routes';

const CART_LINK = { label: 'Xem giỏ hàng', href: routes.cart };

/** Giỏ hàng: lưu ở trình duyệt, đồng bộ với tài khoản khi đã đăng nhập; giá và tồn kho luôn lấy từ danh mục. */
function useCart(userId: string | null | undefined) {
  useCartSync(userId);
  const lines = useSyncExternalStore(subscribeCart, getCartSnapshot, getServerCartSnapshot);
  const catalog = useProducts(lines.map(line => line.productId));
  const items = useMemo(() => resolveCart(lines, catalog.products), [lines, catalog.products]);
  return {
    items,
    /** Đã có dữ liệu của mọi sản phẩm trong giỏ. */
    ready: catalog.ready,
    failed: catalog.failed,
    count: (catalog.ready ? items : lines).reduce((sum, line) => sum + line.quantity, 0),
    total: items.reduce((sum, item) => sum + effectiveUnitPrice(item.product, item.selectedVariant) * item.quantity, 0),
    seed: catalog.seed,
    /** Lấy lại giá và tồn kho ngay. */
    refresh: catalog.refresh,
  };
}

function useMarketplaceState() {
  const router = useRouter();
  const { currentUser, sessionUserId } = useAuth();

  // ---- Modal dùng chung cho mọi trang ----
  const [modal, setModal] = useState<{ kind: 'login'; message?: string } | { kind: 'become-seller' } | null>(null);
  const closeModal = () => setModal(null);
  /** Mở hộp đăng nhập; `message`: vì sao cần đăng nhập. */
  const openLogin = (message?: string) => setModal({ kind: 'login', message });
  const openBecomeSeller = () => (currentUser ? setModal({ kind: 'become-seller' }) : openLogin('Đăng nhập để đăng ký mở gian hàng.'));

  // ---- Giỏ hàng ----
  const { seed, ...cart } = useCart(sessionUserId);

  /** Thêm vào giỏ; trả về false nếu không thêm được (đã báo lý do). */
  const addToCart = (product: Product, quantity = 1, variant = defaultVariant(product)): boolean => {
    const name = `"${shorten(product.title)}"`;
    if (product.variants && !variant) {
      // Chưa biết mua phân loại nào: mở trang sản phẩm để chọn.
      router.push(routes.product(product.slug));
      return false;
    }
    if (!isAvailable(product)) {
      notify.error(`${name} đã hết hàng.`);
      return false;
    }
    const before = getCartSnapshot();
    const stock = variantStock(product, variant);
    if (stock === 0) {
      notify.error(`${name} (${variant}) đã hết hàng.`);
      return false;
    }
    const inCart = before.reduce((sum, line) => sum + (line.productId === product.id && line.variant === variant ? line.quantity : 0), 0);
    const left = (stock ?? Infinity) - inCart;
    if (left < 1) {
      notify.error(`Giỏ hàng đã có toàn bộ ${stock} sản phẩm còn lại của ${name}${variant ? ` (${variant})` : ''}.`, undefined, { link: CART_LINK });
      return false;
    }
    const added = Math.min(quantity, left);
    writeCart(lines => addLine(lines, { productId: product.id, variant }, added));
    if (getCartSnapshot() === before) {
      notify.error(`Giỏ hàng chỉ chứa tối đa ${MAX_CART_LINES} loại sản phẩm. Hãy bỏ bớt hoặc thanh toán trước.`);
      return false;
    }
    seed(product);
    if (added < quantity) notify.info(`Chỉ còn ${left} sản phẩm ${name}: đã thêm ${added} vào giỏ.`, { link: CART_LINK });
    else {
      notify.success(count => (count > 1 ? `Đã thêm ${count} sản phẩm vào giỏ hàng` : `Đã thêm ${name} vào giỏ hàng`),
        { key: 'cart', link: CART_LINK });
    }
    return true;
  };
  const updateCartQuantity = (ref: LineRef, quantity: number) => writeCart(lines => setLineQuantity(lines, ref, quantity));
  const changeCartVariant = (ref: LineRef, variant: string) => writeCart(lines => setLineVariant(lines, ref, variant));
  const removeFromCart = (ref: LineRef) => writeCart(lines => removeLine(lines, ref));
  const clearCart = () => writeCart(() => []);
  const buyNow = (product: Product, quantity = 1, variant?: string) => {
    if (!addToCart(product, quantity, variant)) return;
    if (!currentUser) openLogin();
    router.push(routes.cart);
  };

  // ---- Yêu thích ----
  const saved = useWishlist(sessionUserId);
  const wishlist = {
    ...saved,
    toggle: (product: Product) => {
      if (currentUser) return void saved.toggle(product);
      openLogin('Đăng nhập để lưu sản phẩm yêu thích vào tài khoản.');
    },
  };

  // ---- Điều hướng ----
  const openBuyer = (tab?: BuyerTab) => {
    if (currentUser) return router.push(routes.buyer(tab));
    openLogin('Đăng nhập để xem tài khoản của bạn.');
  };
  /** Kênh người bán (chưa có gian hàng thì trang đó hướng dẫn đăng ký). */
  const openSellerPortal = () => {
    if (currentUser) router.push(routes.seller());
    else openLogin('Đăng nhập để vào kênh người bán.');
  };
  // Đăng nhập bằng tài khoản quản trị thì mở ngay cổng quản trị.
  const onLoggedIn = (user: User) => {
    closeModal();
    if (user.role === 'ADMIN') router.push(routes.admin());
  };
  const onApplicationSent = () => {
    closeModal();
    notify.success('Đã gửi hồ sơ mở gian hàng. Quản trị viên sẽ xem và phản hồi.');
    router.push(routes.seller());
  };

  const modals = (
    <>
      {modal?.kind === 'login' && <LoginModal message={modal.message} onClose={closeModal} onLoggedIn={onLoggedIn} />}
      {modal?.kind === 'become-seller' && currentUser && <BecomeSellerModal user={currentUser} onClose={closeModal} onSubmitted={onApplicationSent} />}
    </>
  );

  return {
    value: {
      cart, addToCart, updateCartQuantity, changeCartVariant, removeFromCart, clearCart, buyNow,
      wishlist,
      openLogin, openBecomeSeller, openBuyer, openSellerPortal,
    },
    modals,
  };
}

export type Marketplace = ReturnType<typeof useMarketplaceState>['value'];

const MarketplaceContext = createContext<Marketplace | null>(null);

/** Giỏ hàng, yêu thích và các modal dùng chung: nằm trong layout nên giữ nguyên khi chuyển trang. */
export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const { value, modals } = useMarketplaceState();
  return (
    <MarketplaceContext.Provider value={value}>
      {children}
      {modals}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  const context = useContext(MarketplaceContext);
  if (!context) throw new Error('useMarketplace must be used within a MarketplaceProvider');
  return context;
}
