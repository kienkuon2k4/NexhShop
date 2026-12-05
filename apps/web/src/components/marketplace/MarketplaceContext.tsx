'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  effectiveUnitPrice, type ModerationEntryDto, type ProductDto, type ReviewDto, type ReviewSummaryDto,
} from '@nextshop/contracts';
import { BecomeSellerModal } from '@/components/auth/BecomeSellerModal';
import { LoginModal } from '@/components/auth/LoginModal';
import type { ModerationEntry } from '@/components/admin/ModerationPanel';
import { useAuth } from '@/context/AuthContext';
import { MOCK_PRODUCTS } from '@/data/mockData';
import { coreApi, toUiProduct } from '@/lib/core-api';
import { useCoreResource } from '@/lib/use-core-resource';
import type { CartItem, Product, ProductReview, UserRole } from '@/types';
import { toModerationEntry, type SubmissionResult } from '@/utils/moderation';
import { routes, type BuyerTab } from './routes';

type ReviewSummaries = Map<string, ReviewSummaryDto>;
type RoleNotice = { requiredRole: UserRole; message: string };
export type NavigateTarget = 'home' | 'seller' | 'admin' | 'seller-register' | 'login' | 'buyer';

/** Ghép số đánh giá và điểm trung bình (core) vào danh mục; MOCK_PRODUCTS chỉ dùng khi chưa tải được từ core. */
function loadCatalog(products: Product[] = MOCK_PRODUCTS, summaries: ReviewSummaries = new Map()): Product[] {
  return products.map(product => {
    const summary = summaries.get(product.id);
    const defaultSellerId = product.category === 'thoitrang' ? 'usr-seller-02' : product.category === 'dientu' ? 'usr-seller-03' : product.category === 'phukien' ? 'usr-seller-04' : 'usr-seller-01';
    const defaultShopName = product.category === 'thoitrang' ? 'NextStreet Fashion Official' : product.category === 'dientu' ? 'TechZone Phụ Kiện & Điện Tử' : product.category === 'phukien' ? 'NextTravel Balo & Tiện Ích' : 'Gia Dụng Thông Minh Việt';
    return {
      ...product,
      sellerId: product.sellerId || defaultSellerId,
      shopName: product.shopName || defaultShopName,
      // Danh sách đánh giá do trang chi tiết tải riêng.
      reviews: [],
      reviewsCount: summary?.count ?? 0,
      rating: summary ? summary.average : (product.rating ?? 0),
    };
  });
}

/**
 * Ghi sản phẩm lên core API (null = xóa). Ném CoreApiError (message hiển thị được) khi server từ chối.
 * Trả về 'pending' khi kiểm duyệt tự động gắn cờ và nội dung chờ quản trị viên duyệt.
 */
async function saveCatalogChange(id: string, product: Product | null): Promise<Product | 'pending' | null> {
  const path = `/catalog/products/${encodeURIComponent(id)}`;
  if (!product) {
    await coreApi(path, { method: 'DELETE' });
    return null;
  }
  // Đánh giá thuộc module reviews, không gửi kèm.
  const saved = await coreApi<{ product: ProductDto } | { pending: true }>(path, {
    method: 'PUT', body: { ...product, reviews: undefined },
  });
  return 'pending' in saved ? 'pending' : toUiProduct(saved.product);
}

const alertError = (error: unknown, fallback: string) => alert(error instanceof Error ? error.message : fallback);

function useMarketplaceState() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const submissions = useRef(new Set<string>());

  // ---- Modal dùng chung cho mọi trang ----
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isBecomeSellerModalOpen, setIsBecomeSellerModalOpen] = useState(false);
  const [roleNotice, setRoleNotice] = useState<RoleNotice | undefined>(undefined);
  const openLogin = useCallback((notice?: RoleNotice) => {
    setRoleNotice(notice);
    setIsLoginModalOpen(true);
  }, []);
  const openBecomeSeller = useCallback(() => setIsBecomeSellerModalOpen(true), []);

  // ---- Danh mục và điểm đánh giá từ core (đồng bộ định kỳ) ----
  const [productsList, setProductsList] = useState(() => loadCatalog());
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const refreshCatalogRef = useRef<() => Promise<void>>(async () => {});
  const summariesRef = useRef<ReviewSummaries>(new Map());
  // Tải lại ngay (sau thao tác đổi giá flash sale, nhãn tài trợ...), không chờ lượt đồng bộ định kỳ.
  const refreshCatalog = useCallback(() => { void refreshCatalogRef.current(); }, []);

  useEffect(() => {
    let active = true;
    const fetchServerCatalog = async () => {
      try {
        const [catalog, reviewSummaries] = await Promise.all([
          coreApi<{ products: ProductDto[] }>('/catalog/products'),
          coreApi<{ summaries: ReviewSummaryDto[] }>('/reviews/summary').catch(() => ({ summaries: [] })),
        ]);
        if (!active) return;
        summariesRef.current = new Map(reviewSummaries.summaries.map(summary => [summary.productId, summary]));
        setProductsList(loadCatalog(catalog.products.map(toUiProduct), summariesRef.current));
        setCatalogLoaded(true);
      } catch (err) {
        console.warn('Lỗi khi đồng bộ sản phẩm từ máy chủ:', err);
      }
    };
    refreshCatalogRef.current = fetchServerCatalog;
    void fetchServerCatalog();
    const interval = setInterval(fetchServerCatalog, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Thay một sản phẩm bằng bản server trả về (giữ điểm đánh giá đã ghép)
  const replaceProduct = useCallback((product: Product) => {
    const [merged] = loadCatalog([product], summariesRef.current);
    setProductsList(prev => prev.some(p => p.id === product.id)
      ? prev.map(p => (p.id === product.id ? merged : p))
      : [merged, ...prev]);
  }, []);

  // ---- Hàng đợi kiểm duyệt: quản trị viên thấy tất cả, người bán thấy sản phẩm mình gửi ----
  const moderationPath = currentUser?.role === 'ADMIN' ? '/admin/moderation'
    : currentUser?.role === 'SELLER' ? '/seller/moderation' : null;
  const { data: moderationEntries, refresh: refreshModeration } = useCoreResource<ModerationEntry[]>(
    moderationPath, (data: { entries: ModerationEntryDto[] }) => data.entries.map(toModerationEntry), []);

  // Gửi sản phẩm lên core; core kiểm duyệt tự động, nội dung bị gắn cờ chờ quản trị viên duyệt.
  const publishProduct = async (key: string, product: Product): Promise<SubmissionResult> => {
    if (submissions.current.has(key)) return 'failed';
    submissions.current.add(key);
    try {
      const saved = await saveCatalogChange(product.id, product);
      if (saved === 'pending') {
        await refreshModeration().catch(() => {});
        return 'pending';
      }
      if (saved) replaceProduct(saved);
      return 'published';
    } catch (error) {
      alertError(error, 'Không lưu được sản phẩm.');
      return 'failed';
    } finally {
      submissions.current.delete(key);
    }
  };

  const submitProduct = (product: Product, action: 'create' | 'edit') => {
    if (currentUser?.role !== 'SELLER') return Promise.resolve<SubmissionResult>('failed');
    const effectiveShopName = currentUser.shopInfo?.shopName || product.shopName || product.brand || 'Gia Dụng Thông Minh Việt';
    product = action === 'create'
      ? { ...product, sellerId: currentUser.id, shopName: effectiveShopName, brand: product.brand || effectiveShopName }
      : { ...product, sellerId: product.sellerId || currentUser.id, shopName: product.shopName || effectiveShopName };
    return publishProduct(action === 'create' ? 'product:create' : `product:${product.id}`, product);
  };

  const updateProduct = (updatedProduct: Product) => {
    setProductsList(prev => prev.map(p => p.id === updatedProduct.id ? updatedProduct : p));
    saveCatalogChange(updatedProduct.id, updatedProduct)
      .then(saved => {
        if (saved === 'pending') {
          alert('Thay đổi bị kiểm duyệt tự động gắn cờ và đang chờ quản trị viên duyệt.');
          refreshCatalog();
          void refreshModeration().catch(() => {});
        } else if (saved) replaceProduct(saved);
      })
      .catch(error => {
        alertError(error, 'Không lưu được thay đổi sản phẩm.');
        refreshCatalog();
      });
  };

  // Nhập kho / giảm tồn kho; server không cho giảm dưới số đã giữ cho đơn
  const adjustStock = async (productId: string, delta: number): Promise<boolean> => {
    if (!Number.isSafeInteger(delta) || delta === 0) return false;
    try {
      const { product } = await coreApi<{ product: ProductDto }>(
        `/catalog/products/${encodeURIComponent(productId)}/stock`, { method: 'POST', body: { delta } });
      replaceProduct(toUiProduct(product));
      return true;
    } catch (error) {
      alertError(error, 'Không cập nhật được tồn kho.');
      return false;
    }
  };

  const setLowStockThreshold = async (productId: string, threshold: number) => {
    const { product } = await coreApi<{ product: ProductDto }>(
      `/catalog/products/${encodeURIComponent(productId)}/low-stock-threshold`, { method: 'PUT', body: { threshold } });
    replaceProduct(toUiProduct(product));
  };

  const deleteProduct = async (productId: string) => {
    try {
      await saveCatalogChange(productId, null);
    } catch (error) {
      alertError(error, 'Không xóa được sản phẩm.');
      return;
    }
    setProductsList(prev => prev.filter(p => p.id !== productId));
  };

  // Quyết định của quản trị viên; core đăng nội dung được duyệt (sản phẩm hoặc đánh giá).
  const decideModeration = async (entry: ModerationEntry, approve: boolean, reason: string) => {
    if (currentUser?.role !== 'ADMIN' || entry.status !== 'pending') return;
    const decisionKey = `decision:${entry.id}`;
    if (submissions.current.has(decisionKey)) return;
    submissions.current.add(decisionKey);
    try {
      await coreApi(`/admin/moderation/${encodeURIComponent(entry.id)}/${approve ? 'approve' : 'reject'}`, {
        method: 'POST', body: { reason: reason || undefined },
      });
      if (approve) refreshCatalog();
    } catch (error) {
      alertError(error, 'Không lưu được quyết định kiểm duyệt.');
    } finally {
      submissions.current.delete(decisionKey);
      void refreshModeration().catch(() => {});
    }
  };

  // Người mua gửi đánh giá; core kiểm tra đã nhận hàng và kiểm duyệt nội dung.
  const addReview = async (productId: string, review: ProductReview): Promise<SubmissionResult> => {
    try {
      const result = await coreApi<{ review: ReviewDto } | { pending: true }>(
        `/catalog/products/${encodeURIComponent(productId)}/reviews`, {
          method: 'POST', body: { rating: review.rating, comment: review.comment, reviewerName: review.userName },
        });
      refreshCatalog();
      return 'pending' in result ? 'pending' : 'published';
    } catch (error) {
      alertError(error, 'Không gửi được đánh giá.');
      return 'failed';
    }
  };

  // ---- Giỏ hàng (trong bộ nhớ, giữ nguyên khi chuyển trang trong layout) ----
  const [cartItems, setCartItems] = useState<CartItem[]>([
    { product: MOCK_PRODUCTS[0], quantity: 1, selectedVariant: 'Bản Tiêu Chuẩn 6.5L' },
    { product: MOCK_PRODUCTS[12], quantity: 1, selectedVariant: 'Size 41 (26cm)' },
  ]);
  // Giỏ hàng luôn dùng giá và tồn kho mới nhất của danh mục.
  const liveCartItems = useMemo(() => cartItems.map(item => ({
    ...item,
    product: productsList.find(product => product.id === item.product.id) ?? item.product,
  })), [cartItems, productsList]);
  const cartCount = liveCartItems.reduce((acc, item) => acc + item.quantity, 0);
  const cartTotal = liveCartItems.reduce((acc, item) => acc + effectiveUnitPrice(item.product) * item.quantity, 0);

  const addToCart = (product: Product, quantity: number = 1) => {
    setCartItems(prev => prev.some(item => item.product.id === product.id)
      ? prev.map(item => item.product.id === product.id ? { ...item, quantity: item.quantity + quantity } : item)
      : [...prev, { product, quantity }]);
    alert(`Đã thêm "${product.title.slice(0, 30)}..." vào giỏ hàng!`);
  };
  const updateCartQuantity = (productId: string, quantity: number) =>
    setCartItems(prev => prev.map(item => item.product.id === productId ? { ...item, quantity } : item));
  const removeFromCart = (productId: string) => setCartItems(prev => prev.filter(item => item.product.id !== productId));
  const clearCart = () => setCartItems([]);

  // ---- Điều hướng ----
  const openProduct = (slug: string) => router.push(routes.product(slug));
  const selectCategory = (cat: string) => {
    // "Flash sale" trên menu mở thẳng sản phẩm đang giảm giá.
    if (cat === 'flash') return openProduct('noi-chien-khong-dau-philips-6-5l');
    // Đang ở trang chủ thì giữ từ khóa tìm kiếm, chỉ đổi ngành hàng.
    const q = window.location.pathname === '/' ? new URLSearchParams(window.location.search).get('q') ?? undefined : undefined;
    router.push(routes.home({ cat, q }));
  };
  // Tìm kiếm mới thì bỏ lọc ngành hàng.
  const search = (query: string) => router.push(routes.home({ q: query }));
  const openBuyer = (tab?: BuyerTab) => {
    if (!currentUser) {
      openLogin({ requiredRole: 'CUSTOMER', message: 'Vui lòng đăng nhập để xem đơn mua và sổ địa chỉ của bạn.' });
      return;
    }
    router.push(routes.buyer(tab));
  };
  const navigate = (view: NavigateTarget, tab?: BuyerTab) => {
    if (view === 'seller-register') return openBecomeSeller();
    if (view === 'login') return openLogin();
    if (view === 'buyer') return openBuyer(tab);
    router.push(view === 'seller' ? routes.seller : view === 'admin' ? routes.admin : routes.home());
  };
  const buyNow = (product: Product, quantity: number = 1) => {
    addToCart(product, quantity);
    if (!currentUser) openLogin();
    router.push(routes.cart);
  };

  // Đăng nhập bằng tài khoản quản trị thì mở ngay Cổng Quản Trị.
  const handleLoginSuccess = (role: UserRole) => {
    setIsLoginModalOpen(false);
    if (role === 'ADMIN') router.push(routes.admin);
  };

  const modals = (
    <>
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        targetRoleNotice={roleNotice}
        onLoginSuccess={handleLoginSuccess}
      />
      <BecomeSellerModal
        isOpen={isBecomeSellerModalOpen}
        onClose={() => setIsBecomeSellerModalOpen(false)}
        onSubmitted={() => router.push(routes.seller)}
      />
    </>
  );

  return {
    value: {
      productsList, catalogLoaded, refreshCatalog,
      moderationEntries, submitProduct, updateProduct, adjustStock, setLowStockThreshold, deleteProduct,
      decideModeration, addReview,
      cartItems: liveCartItems, cartCount, cartTotal, addToCart, updateCartQuantity, removeFromCart, clearCart, buyNow,
      openLogin, openBecomeSeller, openProduct, selectCategory, search, navigate, openBuyer,
    },
    modals,
  };
}

export type Marketplace = ReturnType<typeof useMarketplaceState>['value'];

const MarketplaceContext = createContext<Marketplace | null>(null);

/** State dùng chung của các trang mua sắm: nằm trong layout nên giữ nguyên khi chuyển trang. */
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
