'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { HeroBanner } from '@/components/home/HeroBanner';
import { CardQuad } from '@/components/home/CardQuad';
import { ProductSlider } from '@/components/home/ProductSlider';
import { ProductGrid } from '@/components/home/ProductGrid';
import { ProductDetailView } from '@/components/pdp/ProductDetailView';
import { CartView } from '@/components/cart/CartView';
import { SellerDashboard } from '@/components/seller/SellerDashboard';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { ModerationPanel, type ModerationEntry } from '@/components/admin/ModerationPanel';
import { BuyerDashboard } from '@/components/buyer/BuyerDashboard';
import { BecomeSellerModal } from '@/components/auth/BecomeSellerModal';
import { LoginModal } from '@/components/auth/LoginModal';
import { AccessDeniedView } from '@/components/auth/AccessDeniedView';
import { SupportPopup } from '@/components/support/SupportPopup';
import { useAuth } from '@/context/AuthContext';
import { MOCK_PRODUCTS } from '@/data/mockData';
import { Product, CartItem, UserRole, ProductReview } from '@/types';
import { checkContent, productContent, type SubmissionResult } from '@/utils/moderation';
import { ShieldAlert, Store, Clock, ArrowRight, Search, X } from 'lucide-react';

import { readLegacyCatalog, updateCatalogStorage } from '@/utils/catalog-storage';
import { searchRankedProducts } from '@/utils/search-ranker';

function normalizeVietnamese(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

function loadCatalog(
  changes: Record<string, Product | null> = typeof window === 'undefined' ? {} : readLegacyCatalog().changes,
  moderation: ModerationEntry[] = [],
): Product[] {
  let reviews: Record<string, ProductReview[]> = {};
  if (typeof window !== 'undefined') {
    try {
      reviews = JSON.parse(localStorage.getItem('nextshop_user_reviews') ?? '{}');
    } catch {}
  }
  for (const entry of moderation) {
    if (entry.kind !== 'review' || entry.status !== 'approved') continue;
    reviews ??= {};
    const existing = reviews[entry.productId] ?? [];
    if (!existing.some(review => review.id === entry.review.id)) {
      reviews[entry.productId] = [entry.review, ...existing];
    }
  }

  const defaultMap = new Map(MOCK_PRODUCTS.map(product => [product.id, product]));
  const customProducts: Product[] = [];
  for (const [id, product] of Object.entries(changes ?? {})) {
    if (product) {
      if (defaultMap.has(id)) {
        defaultMap.set(id, product);
      } else {
        customProducts.unshift(product);
      }
    } else {
      defaultMap.delete(id);
    }
  }

  const allProducts = [...customProducts, ...defaultMap.values()];
  return allProducts.map(product => {
    const entries = reviews?.[product.id] ?? [];
    const defaultSellerId = product.category === 'thoitrang' ? 'usr-seller-02' : product.category === 'dientu' ? 'usr-seller-03' : product.category === 'phukien' ? 'usr-seller-04' : 'usr-seller-01';
    const defaultShopName = product.category === 'thoitrang' ? 'NextStreet Fashion Official' : product.category === 'dientu' ? 'TechZone Phụ Kiện & Điện Tử' : product.category === 'phukien' ? 'NextTravel Balo & Tiện Ích' : 'Gia Dụng Thông Minh Việt';
    return {
      ...product,
      sellerId: product.sellerId || defaultSellerId,
      shopName: product.shopName || defaultShopName,
      reviews: entries,
      reviewsCount: entries.length,
      rating: entries.length
        ? Number((entries.reduce((sum, review) => sum + review.rating, 0) / entries.length).toFixed(1))
        : (product.rating ?? 0),
    };
  });
}

async function saveCatalogChange(id: string, product: Product | null) {
  try {
    await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_product', id, product }),
    });
  } catch (err) {
    console.warn('Lỗi khi gửi sản phẩm lên máy chủ:', err);
  }
  return updateCatalogStorage(state => ({ ...state, changes: { ...state.changes, [id]: product } }));
}

export default function Home() {
  const { currentUser, pendingShops, isAuthLoaded } = useAuth();
  const [moderationEntries, setModerationEntries] = useState<ModerationEntry[]>(() =>
    typeof window === 'undefined' ? [] : readLegacyCatalog().moderation,
  );
  const moderationEntriesRef = useRef(moderationEntries);
  const submissions = useRef(new Set<string>());

  const applyModerationEntries = (entries: ModerationEntry[]) => {
    moderationEntriesRef.current = entries;
    setModerationEntries(entries);
  };

  const moderateSubmission = async (
    key: string,
    content: Parameters<typeof checkContent>[0],
    draft: { kind: 'product'; action: 'create' | 'edit'; product: Product; submittedBySellerId?: string }
      | { kind: 'review'; productId: string; review: ProductReview },
    publish: () => void | Promise<void>,
  ): Promise<SubmissionResult> => {
    if (submissions.current.has(key)) return 'failed';
    submissions.current.add(key);
    const isPending = (entry: ModerationEntry) => entry.status === 'pending' && (
      entry.kind === 'product' && draft.kind === 'product' && entry.product.id === draft.product.id
      || entry.kind === 'review' && draft.kind === 'review' && entry.productId === draft.productId
        && entry.review.userEmail === draft.review.userEmail
    );
    try {
      if (moderationEntriesRef.current.some(isPending)) throw new Error('Nội dung này đang chờ quản trị viên duyệt.');
      const result = await checkContent(content);
      if (!result.flagged) {
        await publish();
        return 'published';
      }
      const entry: ModerationEntry = {
        ...draft,
        id: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
        status: 'pending',
        submittedAt: new Date().toISOString(),
        categories: result.categories,
      };
      try {
        await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save_moderation', entry }),
        });
      } catch (err) {
        console.warn('Lỗi khi đồng bộ kiểm duyệt lên máy chủ:', err);
      }
      const saved = await updateCatalogStorage(state => {
        if (state.moderation.some(isPending)) throw new Error('Nội dung này đang chờ quản trị viên duyệt.');
        return { ...state, moderation: [entry, ...state.moderation] };
      });
      applyModerationEntries(saved.moderation);
      return 'pending';
    } catch (error) {
      alert(error instanceof DOMException
        ? 'Không lưu được nội dung trên trình duyệt. Biểu mẫu vẫn được giữ để gửi lại.'
        : error instanceof Error ? error.message : 'Chưa thể gửi nội dung để kiểm duyệt.');
      return 'failed';
    } finally {
      submissions.current.delete(key);
    }
  };

  // Điều hướng màn hình - Khởi tạo trực tiếp từ URL (Mặc định khi truy cập link: luôn ở Trang Chủ 'home')
  const [currentView, setCurrentView] = useState<'home' | 'pdp' | 'cart' | 'seller' | 'admin' | 'buyer'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const v = params.get('view') as any;
      if (v && ['home', 'pdp', 'cart', 'seller', 'admin', 'buyer'].includes(v)) {
        return v;
      }
      try {
        sessionStorage.removeItem('nextshop_current_view');
      } catch {}
    }
    return 'home';
  });

  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('cat') || 'all';
    }
    return 'all';
  });

  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('q') || '';
    }
    return '';
  });

  const [buyerTab, setBuyerTab] = useState<'orders' | 'addresses' | 'profile' | 'settings'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') as any;
      if (tab && ['orders', 'addresses', 'profile', 'settings'].includes(tab)) return tab;
      const s = sessionStorage.getItem('nextshop_buyer_tab') as any;
      if (s && ['orders', 'addresses', 'profile', 'settings'].includes(s)) return s;
    }
    return 'orders';
  });

  const [sellerTab, setSellerTab] = useState<'overview' | 'products' | 'add' | 'orders' | 'marketing'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') as any;
      if (tab && ['overview', 'products', 'add', 'orders', 'marketing'].includes(tab)) return tab;
      const s = sessionStorage.getItem('nextshop_seller_tab') as any;
      if (s && ['overview', 'products', 'add', 'orders', 'marketing'].includes(s)) return s;
    }
    return 'overview';
  });

  const [sellerSubTab, setSellerSubTab] = useState<'boost' | 'flashsale' | 'vouchers'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sub = params.get('subtab') as any;
      if (sub && ['boost', 'flashsale', 'vouchers'].includes(sub)) return sub;
      const s = sessionStorage.getItem('nextshop_seller_subtab') as any;
      if (s && ['boost', 'flashsale', 'vouchers'].includes(s)) return s;
    }
    return 'boost';
  });

  const [adminTab, setAdminTab] = useState<'pending' | 'active_shops' | 'analytics' | 'live_chat' | 'moderation' | 'flash_sales'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') as any;
      if (tab && ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales'].includes(tab)) return tab;
      const s = sessionStorage.getItem('nextshop_admin_tab') as any;
      if (s && ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales'].includes(s)) return s;
    }
    return 'pending';
  });

  // Quản lý Modal
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isBecomeSellerModalOpen, setIsBecomeSellerModalOpen] = useState(false);
  const [roleNotice, setRoleNotice] = useState<{ requiredRole: UserRole; message: string } | undefined>(undefined);

  const [productsList, setProductsList] = useState(() => loadCatalog());

  const [selectedProduct, setSelectedProduct] = useState<Product>(() => {
    if (typeof window !== 'undefined') {
      const slug = new URLSearchParams(window.location.search).get('slug')
        || sessionStorage.getItem('nextshop_selected_slug');
      const product = productsList.find(item => item.slug === slug);
      if (product) return product;
    }
    return productsList[0] ?? MOCK_PRODUCTS[0];
  });

  // Đồng bộ sản phẩm và danh sách kiểm duyệt theo thời gian thực từ Server (và IndexedDB)
  useEffect(() => {
    let active = true;

    const fetchServerCatalog = async () => {
      try {
        const res = await fetch('/api/products', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !data.success) return;

        const serverChanges: Record<string, Product | null> = data.changes || {};
        const serverModeration: ModerationEntry[] = data.moderation || [];

        const catalog = loadCatalog(serverChanges, serverModeration);
        setProductsList(catalog);
        moderationEntriesRef.current = serverModeration;
        setModerationEntries(serverModeration);

        // Cập nhật lại IndexedDB dự phòng
        void updateCatalogStorage(state => ({
          changes: { ...state.changes, ...serverChanges },
          moderation: serverModeration.length > 0 ? serverModeration : state.moderation,
        })).catch(() => {});
      } catch (err) {
        console.warn('Lỗi khi đồng bộ sản phẩm từ máy chủ:', err);
      }
    };

    // 1. Tải trước từ IndexedDB cục bộ (nếu có)
    void updateCatalogStorage(state => state).then(state => {
      if (!active) return;
      const catalog = loadCatalog(state.changes, state.moderation);
      setProductsList(catalog);
      moderationEntriesRef.current = state.moderation;
      setModerationEntries(state.moderation);
    }).catch(() => {});

    // 2. Tải ngay từ máy chủ và thiết lập chu kỳ đồng bộ 3 giây/lần
    void fetchServerCatalog();
    const interval = setInterval(fetchServerCatalog, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const publishReview = (productId: string, review: ProductReview, persist = true) => {
    if (persist) {
      const saved = JSON.parse(localStorage.getItem('nextshop_user_reviews') ?? '{}');
      saved[productId] = [review, ...(saved[productId] || []).filter((item: ProductReview) => item.id !== review.id)];
      localStorage.setItem('nextshop_user_reviews', JSON.stringify(saved));
    }

    setProductsList(prev => {
      const updated = prev.map(p => {
        if (p.id === productId) {
          const newReviews = [review, ...(p.reviews || []).filter(item => item.id !== review.id)];
          const count = newReviews.length;
          const avg = Number((newReviews.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(1));
          return {
            ...p,
            reviews: newReviews,
            reviewsCount: count,
            rating: avg
          };
        }
        return p;
      });

      return updated;
    });

    setSelectedProduct(prev => {
      if (prev.id === productId) {
        const newReviews = [review, ...(prev.reviews || []).filter(item => item.id !== review.id)];
        const count = newReviews.length;
        const avg = Number((newReviews.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(1));
        return {
          ...prev,
          reviews: newReviews,
          reviewsCount: count,
          rating: avg
        };
      }
      return prev;
    });
  };

  const handleAddReview = (productId: string, review: ProductReview) =>
    moderateSubmission(`review:${productId}:${review.userEmail}`, {
      text: `${review.userName}\n${review.comment}`,
      images: [],
    }, { kind: 'review', productId, review }, () => publishReview(productId, review));

  // Giỏ hàng
  const [cartItems, setCartItems] = useState<CartItem[]>([
    { product: MOCK_PRODUCTS[0], quantity: 1, selectedVariant: 'Bản Tiêu Chuẩn 6.5L' },
    { product: MOCK_PRODUCTS[12], quantity: 1, selectedVariant: 'Size 41 (26cm)' }
  ]);

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartAmount = cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  // Kiểm tra xem người dùng hiện tại có hồ sơ mở shop đang chờ duyệt không
  const myPendingShop = pendingShops.find(
    s => s.userEmail === currentUser?.email && s.status === 'PENDING'
  );
  const pendingRequestsCount = pendingShops.filter(s => s.status === 'PENDING').length;

  // 1. Khôi phục trạng thái trang từ URL Search Params hoặc sessionStorage khi F5
  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const params = new URLSearchParams(window.location.search);
      let view = params.get('view') as any;
      const slug = params.get('slug');
      const tab = params.get('tab') as any;
      const subtab = params.get('subtab') as any;
      const cat = params.get('cat');
      const q = params.get('q');

      // Nếu trên URL chưa có view, mặc định luôn là 'home' (giao diện trang chủ khi truy cập link web)
      if (!view) {
        view = 'home';
      }

      const validViews = ['home', 'pdp', 'cart', 'seller', 'admin', 'buyer'];
      if (view && validViews.includes(view)) {
        setCurrentView(view);

        if (view === 'pdp') {
          const targetSlug = slug || sessionStorage.getItem('nextshop_selected_slug');
          if (targetSlug) {
            const found = productsList.find(p => p.slug === targetSlug);
            if (found) setSelectedProduct(found);
          }
        }

        if (view === 'buyer') {
          const targetTab = tab || sessionStorage.getItem('nextshop_buyer_tab');
          if (targetTab && ['orders', 'addresses', 'profile', 'settings'].includes(targetTab)) {
            setBuyerTab(targetTab);
          }
        }

        if (view === 'seller') {
          const targetTab = tab || sessionStorage.getItem('nextshop_seller_tab');
          if (targetTab && ['overview', 'products', 'add', 'orders', 'marketing'].includes(targetTab)) {
            setSellerTab(targetTab);
          }
          const targetSubTab = subtab || sessionStorage.getItem('nextshop_seller_subtab');
          if (targetSubTab && ['boost', 'flashsale', 'vouchers'].includes(targetSubTab)) {
            setSellerSubTab(targetSubTab);
          }
        }

        if (view === 'admin') {
          const targetTab = tab || sessionStorage.getItem('nextshop_admin_tab');
          if (targetTab && ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales'].includes(targetTab)) {
            setAdminTab(targetTab);
          }
        }
      }

      if (cat) {
        setSelectedCategory(cat);
      }
      if (q !== null && q !== undefined) {
        setSearchQuery(q);
      }
    } catch {
      // Ignored
    }
  }, [productsList]);

  // 2. Lắng nghe sự kiện Back/Forward của trình duyệt để lùi/tiến trang tự nhiên
  React.useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const view = (params.get('view') as any) || 'home';
      const slug = params.get('slug');
      const tab = params.get('tab') as any;
      const subtab = params.get('subtab') as any;
      const cat = params.get('cat');
      const q = params.get('q');

      if (['home', 'pdp', 'cart', 'seller', 'admin', 'buyer'].includes(view)) {
        setCurrentView(view);
        if (view === 'pdp' && slug) {
          const found = productsList.find(p => p.slug === slug);
          if (found) setSelectedProduct(found);
        }
        if (view === 'buyer' && tab) setBuyerTab(tab);
        if (view === 'seller') {
          if (tab) setSellerTab(tab);
          if (subtab) setSellerSubTab(subtab);
        }
        if (view === 'admin' && tab) setAdminTab(tab);
      }
      if (cat) setSelectedCategory(cat);
      setSearchQuery(q || '');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [productsList]);

  // 3. Tự động đồng bộ trạng thái hiện tại lên URL và sessionStorage mỗi khi đổi trang/tab
  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const params = new URLSearchParams();
      if (currentView !== 'home') {
        params.set('view', currentView);
      }
      if (currentView === 'pdp' && selectedProduct?.slug) {
        params.set('slug', selectedProduct.slug);
      }
      if (currentView === 'buyer' && buyerTab) {
        params.set('tab', buyerTab);
      }
      if (currentView === 'seller') {
        if (sellerTab) params.set('tab', sellerTab);
        if (sellerTab === 'marketing' && sellerSubTab) params.set('subtab', sellerSubTab);
      }
      if (currentView === 'admin' && adminTab) {
        params.set('tab', adminTab);
      }
      if (currentView === 'home') {
        if (selectedCategory && selectedCategory !== 'all') {
          params.set('cat', selectedCategory);
        }
        if (searchQuery.trim()) {
          params.set('q', searchQuery.trim());
        }
      }

      const queryString = params.toString() ? `?${params.toString()}` : window.location.pathname;

      if (window.location.search !== (params.toString() ? `?${params.toString()}` : '')) {
        window.history.replaceState({ view: currentView }, '', queryString);
      }

      // Lưu trữ vào sessionStorage để đảm bảo F5 luôn giữ đúng trang
      sessionStorage.setItem('nextshop_current_view', currentView);
      if (selectedProduct?.slug) sessionStorage.setItem('nextshop_selected_slug', selectedProduct.slug);
      if (buyerTab) sessionStorage.setItem('nextshop_buyer_tab', buyerTab);
      if (sellerTab) sessionStorage.setItem('nextshop_seller_tab', sellerTab);
      if (sellerSubTab) sessionStorage.setItem('nextshop_seller_subtab', sellerSubTab);
      if (adminTab) sessionStorage.setItem('nextshop_admin_tab', adminTab);
    } catch {
      // Ignored
    }
  }, [currentView, selectedProduct?.slug, buyerTab, sellerTab, sellerSubTab, adminTab, selectedCategory, searchQuery]);

  // Thêm/Sửa/Xóa sản phẩm của Người Bán
  const handleAddNewProductBySeller = async (newProduct: Product) => {
    await saveCatalogChange(newProduct.id, newProduct);
    setProductsList(prev => [newProduct, ...prev.filter(product => product.id !== newProduct.id)]);
  };

  const handleUpdateProductBySeller = (updatedProduct: Product) => {
    setProductsList(prev => prev.map(p => p.id === updatedProduct.id ? updatedProduct : p));
    void saveCatalogChange(updatedProduct.id, updatedProduct);
  };

  // Cộng/trừ tồn kho (nhập kho, hoàn kho khi duyệt trả hàng) và lưu lại vào danh mục
  const handleAdjustStock = (productId: string, delta: number): boolean => {
    const product = productsList.find(p => p.id === productId);
    if (!product || !Number.isSafeInteger(delta)) return false;
    // Sản phẩm cũ chưa có số tồn: dùng cùng mặc định với form sửa sản phẩm (50 nếu còn hàng)
    const base = product.stockQuantity ?? (product.inStock ? 50 : 0);
    const stockQuantity = Math.max(0, base + delta);
    const updated: Product = { ...product, stockQuantity, inStock: stockQuantity > 0 };
    handleUpdateProductBySeller(updated);
    void saveCatalogChange(productId, updated).catch(() => {
      console.warn('Could not persist stock change.');
    });
    return true;
  };

  const submitProduct = (product: Product, action: 'create' | 'edit') => {
    if (currentUser?.role !== 'SELLER') return Promise.resolve<SubmissionResult>('failed');
    const effectiveShopName = currentUser.shopInfo?.shopName || product.shopName || product.brand || 'Gia Dụng Thông Minh Việt';
    if (action === 'create') {
      product = { 
        ...product, 
        sellerId: currentUser.id, 
        shopName: effectiveShopName,
        brand: product.brand || effectiveShopName 
      };
    } else {
      product = {
        ...product,
        sellerId: product.sellerId || currentUser.id,
        shopName: product.shopName || effectiveShopName
      };
    }
    return moderateSubmission(
      action === 'create' ? 'product:create' : `product:${product.id}`,
      productContent(product),
      { kind: 'product', action, product, submittedBySellerId: currentUser.id },
      async () => {
        if (action === 'create') await handleAddNewProductBySeller(product);
        else {
          await saveCatalogChange(product.id, product);
          handleUpdateProductBySeller(product);
        }
      },
    );
  };

  const decideModeration = async (entry: ModerationEntry, approve: boolean, reason: string) => {
    if (currentUser?.role !== 'ADMIN' || !moderationEntriesRef.current.some(
      item => item.id === entry.id && item.status === 'pending',
    )) return;
    if (approve && (
      entry.kind === 'review' && !productsList.some(product => product.id === entry.productId)
      || entry.kind === 'product' && entry.action === 'edit' && !productsList.some(product => product.id === entry.product.id)
    )) {
      alert('Sản phẩm không còn trong danh mục.');
      return;
    }
    const decisionKey = `decision:${entry.id}`;
    if (submissions.current.has(decisionKey)) return;
    submissions.current.add(decisionKey);
    const decidedBy = currentUser.name;
    const decidedAt = new Date().toISOString();
    try {
      await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'decide_moderation',
          entryId: entry.id,
          approve,
          reason,
          decidedBy,
        }),
      });
    } catch (err) {
      console.warn('Lỗi khi gửi quyết định kiểm duyệt lên máy chủ:', err);
    }
    try {
      const saved = await updateCatalogStorage(state => {
        if (!state.moderation.some(item => item.id === entry.id && item.status === 'pending')) {
          throw new Error('Nội dung đã được xử lý trên một tab khác.');
        }
        if (approve && entry.kind === 'product' && state.changes[entry.product.id] === null) {
          throw new Error('Sản phẩm đã bị xóa.');
        }
        return {
          changes: approve && entry.kind === 'product'
            ? { ...state.changes, [entry.product.id]: entry.product }
            : state.changes,
          moderation: state.moderation.map(item => item.id === entry.id
            ? { ...item, status: approve ? 'approved' : 'rejected', reason, decidedAt, decidedBy }
            : item),
        };
      });
      applyModerationEntries(saved.moderation);
      if (approve && entry.kind === 'review') publishReview(entry.productId, entry.review, false);
    } catch {
      alert('Không lưu được quyết định kiểm duyệt.');
      return;
    } finally {
      submissions.current.delete(decisionKey);
    }
    if (!approve || entry.kind === 'review') return;
    if (entry.action === 'create') setProductsList(prev => [
      entry.product, ...prev.filter(product => product.id !== entry.product.id),
    ]);
    else handleUpdateProductBySeller(entry.product);
  };

  const handleDeleteProductBySeller = async (productId: string) => {
    try {
      await saveCatalogChange(productId, null);
    } catch {
      alert('Không lưu được thay đổi danh mục.');
      return;
    }
    setProductsList(prev => prev.filter(p => p.id !== productId));
  };

  // Xử lý giỏ hàng
  const handleAddToCart = (product: Product, quantity: number = 1) => {
    setCartItems(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [...prev, { product, quantity }];
    });
    alert(`Đã thêm "${product.title.slice(0, 30)}..." vào giỏ hàng!`);
  };

  const handleBuyNow = (product: Product, quantity: number = 1) => {
    handleAddToCart(product, quantity);
    if (!currentUser) {
      setIsLoginModalOpen(true);
    }
    setCurrentView('cart');
  };

  const handleUpdateQuantity = (productId: string, quantity: number) => {
    setCartItems(prev => 
      prev.map(item => item.product.id === productId ? { ...item, quantity } : item)
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCartItems(prev => prev.filter(item => item.product.id !== productId));
  };

  // Điều hướng xem sản phẩm
  const handleSelectProductBySlug = (slug: string) => {
    const found = productsList.find(p => p.slug === slug);
    if (found) {
      setSelectedProduct(found);
      setCurrentView('pdp');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCategoryFilter = (cat: string) => {
    setSelectedCategory(cat);
    if (cat === 'flash') {
      handleSelectProductBySlug('noi-chien-khong-dau-philips-6-5l');
      return;
    }
    setCurrentView('home');
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    if (query.trim()) {
      setSelectedCategory('all');
    }
    if (currentView !== 'home') {
      setCurrentView('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Khi đăng xuất tài khoản, tự động đưa người dùng về giao diện Trang Chủ
  React.useEffect(() => {
    if (!currentUser && (currentView === 'admin' || currentView === 'seller' || currentView === 'buyer')) {
      setCurrentView('home');
    }
  }, [currentUser, currentView]);

  // Khi đăng nhập thành công: Nếu là ADMIN thì chuyển ngay tới trang quản trị sàn
  const handleLoginSuccess = (role: UserRole) => {
    setIsLoginModalOpen(false);
    if (role === 'ADMIN') {
      setCurrentView('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Điều hướng có kiểm soát từ Header & Menu
  const handleNavigate = (view: 'home' | 'seller' | 'admin' | 'seller-register' | 'login' | 'buyer', tab?: 'orders' | 'addresses' | 'profile' | 'settings') => {
    if (view === 'seller-register') {
      setIsBecomeSellerModalOpen(true);
      return;
    }
    if (view === 'login') {
      setRoleNotice(undefined);
      setIsLoginModalOpen(true);
      return;
    }
    if (view === 'buyer') {
      if (!currentUser) {
        setRoleNotice({
          requiredRole: 'CUSTOMER',
          message: 'Vui lòng đăng nhập để xem đơn mua và sổ địa chỉ của bạn.'
        });
        setIsLoginModalOpen(true);
        return;
      }
      if (tab) setBuyerTab(tab);
      setCurrentView('buyer');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setCurrentView(view);
  };

  // Danh sách sản phẩm hiển thị theo Category và Từ khóa tìm kiếm:
  // Xếp theo thứ tự ưu tiên: Từ ngữ giống chính xác trong sản phẩm -> Giống ngữ nghĩa/tương tự
  const filteredProducts = React.useMemo(() => {
    let list = productsList;
    if (selectedCategory && selectedCategory !== 'all') {
      list = list.filter(p => p.category === selectedCategory);
    }
    if (!searchQuery.trim()) {
      return list;
    }
    return searchRankedProducts(list, searchQuery);
  }, [productsList, selectedCategory, searchQuery]);

  // =========================================================================
  // BẢO VỆ ROUTE: GIAO DIỆN QUẢN TRỊ VIÊN (ADMIN CONSOLE)
  // Chỉ duy nhất tài khoản có role === 'ADMIN' mới được vào!
  // =========================================================================
  if (currentView === 'admin') {
    if (!isAuthLoaded) {
      return (
        <div className="min-h-screen bg-[#0f172a] flex items-center justify-center text-white">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs font-bold text-slate-300">Đang tải Cổng Quản Trị...</span>
          </div>
        </div>
      );
    }

    if (currentUser?.role === 'ADMIN') {
      return (
        <AdminDashboard 
          onBackToMarketplace={() => setCurrentView('home')} 
          initialTab={adminTab}
          onTabChange={(tab) => setAdminTab(tab)}
          moderation={<ModerationPanel entries={moderationEntries} onDecision={decideModeration} />}
          products={productsList}
          onUpdateProduct={handleUpdateProductBySeller}
        />
      );
    }

    // Nếu không phải ADMIN -> Hiển thị màn hình 403 Forbidden chuẩn
    return (
      <div className="min-h-screen flex flex-col bg-[#f1f5f9]">
        <Header 
          cartCount={totalCartCount}
          cartTotal={totalCartAmount}
          onOpenCart={() => setCurrentView('cart')}
          onSelectCategory={handleCategoryFilter}
          onSearch={handleSearch}
          searchQuery={searchQuery}
          products={productsList}
          onSelectProduct={handleSelectProductBySlug}
          onGoHome={() => {
            setCurrentView('home');
            setSelectedCategory('all');
            setSearchQuery('');
          }}
          onNavigate={handleNavigate}
        />
        <div className="flex-1">
          <AccessDeniedView 
            type="admin_forbidden"
            onBackToMarketplace={() => setCurrentView('home')}
            onOpenLogin={() => {
              setRoleNotice({
                requiredRole: 'ADMIN',
                message: 'Vui lòng đăng nhập với tài khoản có quyền Quản Trị Viên để mở Cổng Quản Trị Sàn.'
              });
              setIsLoginModalOpen(true);
            }}
            onOpenRegisterSeller={() => setIsBecomeSellerModalOpen(true)}
          />
        </div>
        <Footer />
        <LoginModal 
          isOpen={isLoginModalOpen} 
          onClose={() => setIsLoginModalOpen(false)} 
          targetRoleNotice={roleNotice}
          onLoginSuccess={handleLoginSuccess}
        />
        <SupportPopup 
          onOpenSellerRegister={() => setIsBecomeSellerModalOpen(true)}
          onOpenLoginModal={() => setIsLoginModalOpen(true)}
        />
      </div>
    );
  }

  // =========================================================================
  // BẢO VỆ ROUTE: KÊNH NGƯỜI BÁN (SELLER CENTRAL)
  // Chỉ tài khoản có role === 'SELLER' (đã có shop được duyệt) mới được vào!
  // =========================================================================
  if (currentView === 'seller') {
    if (!isAuthLoaded) {
      return (
        <div className="min-h-screen bg-[#111827] flex items-center justify-center text-white">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs font-bold text-slate-300">Đang tải Kênh Người Bán...</span>
          </div>
        </div>
      );
    }

    if (currentUser?.role === 'SELLER') {
      const shopName = currentUser.shopInfo?.shopName || 'Gia Dụng Thông Minh Việt';
      const pendingProducts = moderationEntries.flatMap(entry => {
        if (entry.kind !== 'product' || entry.status !== 'pending') return [];
        const ownerId = entry.submittedBySellerId ?? entry.product.sellerId;
        return (ownerId ? ownerId === currentUser.id : (entry.product.shopName === shopName || entry.product.brand === shopName))
          ? [entry] : [];
      });
      return (
        <>
          <SellerDashboard 
            shopName={shopName}
            products={productsList.filter(p => {
              if (p.sellerId) return p.sellerId === currentUser.id;
              if (p.shopName) return p.shopName === shopName;
              return p.brand === shopName;
            })}
            pendingProducts={pendingProducts}
            onSubmitProduct={submitProduct}
            onUpdateProduct={handleUpdateProductBySeller}
            onAdjustStock={handleAdjustStock}
            onDeleteProduct={handleDeleteProductBySeller}
            onBackToMarketplace={() => setCurrentView('home')}
            initialTab={sellerTab}
            onTabChange={(tab) => setSellerTab(tab as any)}
            initialSubTab={sellerSubTab}
            onSubTabChange={(sub) => setSellerSubTab(sub as any)}
          />
          <SupportPopup 
            onOpenSellerRegister={() => setIsBecomeSellerModalOpen(true)}
            onOpenLoginModal={() => setIsLoginModalOpen(true)}
          />
        </>
      );
    }

    // Nếu người dùng có đơn đăng ký đang chờ duyệt
    const accessType = myPendingShop ? 'seller_pending' : 'seller_required';

    return (
      <div className="min-h-screen flex flex-col bg-[#f1f5f9]">
        <Header 
          cartCount={totalCartCount}
          cartTotal={totalCartAmount}
          onOpenCart={() => setCurrentView('cart')}
          onSelectCategory={handleCategoryFilter}
          onSearch={handleSearch}
          searchQuery={searchQuery}
          products={productsList}
          onSelectProduct={handleSelectProductBySlug}
          onGoHome={() => {
            setCurrentView('home');
            setSelectedCategory('all');
            setSearchQuery('');
          }}
          onNavigate={handleNavigate}
        />
        <div className="flex-1">
          <AccessDeniedView 
            type={accessType}
            onBackToMarketplace={() => setCurrentView('home')}
            onOpenLogin={() => {
              setRoleNotice({
                requiredRole: 'ADMIN',
                message: 'Vui lòng đăng nhập với tài khoản Quản Trị Viên để thẩm định và phê duyệt hồ sơ này.'
              });
              setIsLoginModalOpen(true);
            }}
            onOpenRegisterSeller={() => setIsBecomeSellerModalOpen(true)}
          />
        </div>
        <Footer />
        <LoginModal 
          isOpen={isLoginModalOpen} 
          onClose={() => setIsLoginModalOpen(false)} 
          targetRoleNotice={roleNotice}
          onLoginSuccess={handleLoginSuccess}
        />
        <BecomeSellerModal 
          isOpen={isBecomeSellerModalOpen}
          onClose={() => setIsBecomeSellerModalOpen(false)}
        />
        <SupportPopup 
          onOpenSellerRegister={() => setIsBecomeSellerModalOpen(true)}
          onOpenLoginModal={() => setIsLoginModalOpen(true)}
        />
      </div>
    );
  }

  // =========================================================================
  // GIAO DIỆN KHÁCH HÀNG (CUSTOMER MARKETPLACE)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-[#f1f5f9]">
      
      {/* 1. HEADER CHUẨN NEXTSHOP KÈM PHÂN QUYỀN VAI TRÒ */}
      <Header 
        cartCount={totalCartCount}
        cartTotal={totalCartAmount}
        onOpenCart={() => setCurrentView('cart')}
        onSelectCategory={handleCategoryFilter}
        onSearch={handleSearch}
        searchQuery={searchQuery}
        products={productsList}
        onSelectProduct={handleSelectProductBySlug}
        onGoHome={() => {
          setCurrentView('home');
          setSelectedCategory('all');
          setSearchQuery('');
        }}
        onNavigate={handleNavigate}
      />

      {/* 2. THANH THÔNG BÁO TRẠNG THÁI HỆ THỐNG / HỒ SƠ PHÂN QUYỀN */}
      {currentUser?.role === 'ADMIN' && pendingRequestsCount > 0 && (
        <div className="bg-rose-50 border-b border-rose-200 px-3 sm:px-4 py-2 text-xs">
          <div className="max-w-[1500px] w-full mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-rose-800 font-bold">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>[Quản Trị Sàn] Có <strong>{pendingRequestsCount} hồ sơ mở gian hàng mới</strong> đang chờ bạn thẩm định và phê duyệt.</span>
            </span>
            <button
              onClick={() => setCurrentView('admin')}
              className="text-rose-700 hover:text-rose-900 font-extrabold underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Vào duyệt ngay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {currentUser?.role === 'CUSTOMER' && myPendingShop && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-4 py-2 text-xs">
          <div className="max-w-[1500px] w-full mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-amber-900 font-bold">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Hồ sơ mở shop <strong>“{myPendingShop.shopName}”</strong> của bạn đang chờ Ban Quản Trị duyệt.</span>
            </span>
            <button
              onClick={() => setCurrentView('seller')}
              className="text-amber-800 hover:text-amber-950 font-extrabold underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Xem tiến trình</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3. BODY CONTENT (CHUYỂN ĐỔI THEO VIEW) */}
      <div className="flex-1 max-w-[1500px] w-full mx-auto px-3 sm:px-4 md:px-6 py-4 md:py-6">
        
        {/* VIEW: TRANG CHỦ */}
        {currentView === 'home' && (
          <div className="space-y-6">
            {searchQuery.trim() ? (
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                    <Search className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-slate-900">
                      Kết quả tìm kiếm cho: <span className="text-amber-600">&ldquo;{searchQuery}&rdquo;</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tìm thấy <strong className="text-slate-800">{filteredProducts.length}</strong> sản phẩm phù hợp
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Xóa tìm kiếm / Hiện tất cả</span>
                </button>
              </div>
            ) : (
              <>
                <HeroBanner 
                  onExploreDeals={() => handleSelectProductBySlug('noi-chien-khong-dau-philips-6-5l')}
                  onSelectCategory={handleCategoryFilter}
                />

                <CardQuad 
                  onSelectProduct={handleSelectProductBySlug}
                  onSelectCategory={handleCategoryFilter}
                />

                <ProductSlider 
                  products={filteredProducts}
                  onSelectProduct={handleSelectProductBySlug}
                  onAddToCart={handleAddToCart}
                />
              </>
            )}

            <ProductGrid 
              products={filteredProducts}
              selectedCategory={selectedCategory}
              onSelectCategory={handleCategoryFilter}
              onSelectProduct={handleSelectProductBySlug}
              onAddToCart={handleAddToCart}
            />
          </div>
        )}

        {/* VIEW: CHI TIẾT SẢN PHẨM (PDP & BUY BOX) */}
        {currentView === 'pdp' && (
          <ProductDetailView 
            product={selectedProduct}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
            onBackToHome={() => setCurrentView('home')}
            onAddReview={handleAddReview}
          />
        )}

        {/* VIEW: GIỎ HÀNG & CHECKOUT */}
        {currentView === 'cart' && (
          <CartView 
            items={cartItems}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveFromCart}
            onBackToShopping={() => setCurrentView('home')}
            onClearCart={() => setCartItems([])}
            onOpenLoginModal={() => setIsLoginModalOpen(true)}
            onViewBuyerDashboard={(tab) => {
              if (tab) setBuyerTab(tab);
              setCurrentView('buyer');
            }}
          />
        )}

        {/* VIEW: BẢNG ĐIỀU KHIỂN & ĐƠN HÀNG NGƯỜI MUA (BUYER DASHBOARD) */}
        {currentView === 'buyer' && (
          <BuyerDashboard 
            initialTab={buyerTab}
            onTabChange={(tab) => setBuyerTab(tab as any)}
            onBackToShopping={() => setCurrentView('home')}
            onAddReview={handleAddReview}
            productsList={productsList}
            onReOrder={(order) => {
              order.items.forEach(item => {
                handleAddToCart(item.product, item.quantity);
              });
              setCurrentView('cart');
            }}
          />
        )}

      </div>

      {/* 4. FOOTER ĐA TẦNG ĐẲNG CẤP */}
      <Footer />

      {/* MODAL ĐĂNG NHẬP / PHÂN QUYỀN (RBAC AUTH) */}
      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => setIsLoginModalOpen(false)} 
        targetRoleNotice={roleNotice}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* MODAL ĐĂNG KÝ TRỞ THÀNH NGƯỜI BÁN (CUSTOMER -> PENDING SELLER) */}
      <BecomeSellerModal 
        isOpen={isBecomeSellerModalOpen}
        onClose={() => setIsBecomeSellerModalOpen(false)}
        onSubmitted={() => {
          // Sau khi nộp đơn, có thể chuyển hướng xem trạng thái
          setCurrentView('seller');
        }}
      />

      {/* POPUP HỖ TRỢ TRỰC TUYẾN 24/7 (NEXTCARE LIVE CHAT) */}
      <SupportPopup 
        onOpenSellerRegister={() => setIsBecomeSellerModalOpen(true)}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
      />

    </div>
  );
}
