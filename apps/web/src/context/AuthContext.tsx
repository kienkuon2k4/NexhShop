'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { AddressDto, CheckoutDto, CheckoutRequest, OrderDto, ShopApplicationDto, ShopDto, UserDto } from '@nextshop/contracts';
import { User, ShopRegistrationRequest, ShippingAddress, BuyerOrder } from '@/types';

import { CoreApiError, coreApi, formatDate, toAddressInput, toUiAddress, toUiOrder, toUiUser } from '@/lib/core-api';
import { notify } from '@/lib/notify';

// Mọi tài khoản (kể cả đăng nhập Google + OTP) đều là tài khoản core, phiên là cookie httpOnly của core.

interface AuthContextType {
  currentUser: User | null;
  isAuthLoaded: boolean;
  /** Id người đang đăng nhập; null: khách; undefined: chưa biết (đang khôi phục phiên, hoặc không hỏi được server). */
  sessionUserId: string | null | undefined;
  /** Ném CoreApiError (message hiển thị được) khi sai thông tin hoặc lỗi mạng. */
  login: (email: string, password: string, remember?: boolean) => Promise<User>;
  register: (email: string, password: string, name?: string) => Promise<User>;
  logout: () => Promise<void>;
  /** Hồ sơ mở shop: của chính mình (người mua) hoặc toàn sàn (quản trị viên). */
  pendingShops: ShopApplication[];
  /** Các hàm dưới ném CoreApiError (message hiển thị được) khi server từ chối. */
  submitShopRegistration: (data: ShopRegistrationRequest) => Promise<void>;
  approveShop: (applicationId: string) => Promise<void>;
  rejectShop: (applicationId: string, reason?: string) => Promise<void>;
  // Quản lý Sổ địa chỉ Người Mua
  addresses: ShippingAddress[];
  addShippingAddress: (addr: Omit<ShippingAddress, 'id'>) => Promise<ShippingAddress>;
  updateShippingAddress: (addr: ShippingAddress) => Promise<void>;
  deleteShippingAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
  // Đơn mua hàng của người đang đăng nhập (core API). Các hàm ném CoreApiError khi server từ chối.
  buyerOrders: BuyerOrder[];
  /** Đã tải danh sách đơn mua ít nhất một lần. */
  buyerOrdersLoaded: boolean;
  /** Nạp lại tài khoản từ server (vd. vừa xác nhận email mới). */
  reloadUser: () => Promise<void>;
  updateUserProfile: (data: { name?: string; phone?: string }) => Promise<void>;
  /**
   * Đặt hàng; giỏ nhiều shop trả về nhiều đơn. Trả về mảng rỗng nếu kho chưa xác nhận kịp (đơn vẫn đang xử lý,
   * sẽ hiện trong Đơn mua khi xong). Kho từ chối (hết hàng, giá đổi...) thì ném CoreApiError.
   */
  placeOrder: (request: CheckoutRequest) => Promise<BuyerOrder[]>;
  /** Thanh toán (giả lập) các đơn trả trước của một lần đặt hàng. */
  payCheckout: (checkoutId: string) => Promise<BuyerOrder[]>;
  cancelOrder: (orderId: string) => Promise<void>;
  /** Người mua báo đã nhận được hàng của đơn đang giao. */
  confirmReceived: (orderId: string) => Promise<void>;
  requestReturn: (orderId: string, input: {
    items: { productId: string; variant?: string; quantity: number }[];
    reason: string;
    note?: string;
  }) => Promise<void>;
}

export type ShopApplication = ShopRegistrationRequest & {
  id: string;
  userEmail: string;
  userName: string;
  status: ShopApplicationDto['status'];
  createdAt: string;
  rejectReason?: string;
};

const toShopApplication = (dto: ShopApplicationDto): ShopApplication => ({
  id: dto.id,
  userEmail: dto.userEmail,
  userName: dto.userName,
  shopName: dto.shopName,
  description: dto.description,
  category: dto.category,
  phone: dto.phone,
  taxOrId: dto.taxOrId,
  address: dto.address,
  openTime: dto.openTime,
  closeTime: dto.closeTime,
  status: dto.status,
  createdAt: formatDate(dto.createdAt),
  rejectReason: dto.rejectReason ?? undefined,
});

/** User của core kèm gian hàng nếu là người bán. */
async function loadUiUser(user: UserDto): Promise<User> {
  if (user.role !== 'SELLER') return toUiUser(user);
  const shop = await coreApi<{ shop: ShopDto | null }>('/me/shop').then(res => res.shop).catch(() => null);
  return toUiUser(user, shop);
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Phiên đăng nhập nằm ở server (cookie httpOnly). Trình duyệt không lưu thông tin user.
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoaded, setIsAuthLoaded] = useState(false);
  // Đánh dấu người dùng đã tự đăng nhập/đăng xuất, để kết quả khôi phục phiên đến muộn không ghi đè.
  const authChanged = useRef(false);

  // Quản lý Sổ địa chỉ người mua
  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);

  // Khôi phục phiên từ cookie của core (đăng nhập mật khẩu hoặc Google đều như nhau). Không hỏi được server (mất mạng,
  // server đang khởi động lại) thì chưa kết luận là khách: thử lại sau vài giây.
  const [isSessionKnown, setIsSessionKnown] = useState(false);
  useEffect(() => {
    let mounted = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const restore = async () => {
      let user: User | null = null;
      let known = true;
      try {
        user = await loadUiUser((await coreApi<{ user: UserDto }>('/auth/me')).user);
      } catch (error) {
        known = error instanceof CoreApiError && error.status === 401;
      }
      if (!mounted) return;
      if (user && !authChanged.current) setCurrentUser(user);
      setIsAuthLoaded(true);
      if (known) setIsSessionKnown(true);
      else retry = setTimeout(restore, 5_000);
    };
    void restore();
    return () => {
      mounted = false;
      clearTimeout(retry);
    };
  }, []);
  const sessionUserId = currentUser ? currentUser.id : isSessionKnown ? null : undefined;

  // Tải sổ địa chỉ theo người đang đăng nhập.
  const addressOwner = currentUser?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: ShippingAddress[] = [];
      if (addressOwner) {
        try {
          next = (await coreApi<{ addresses: AddressDto[] }>('/me/addresses')).addresses.map(toUiAddress);
        } catch (error) {
          console.error('Không tải được sổ địa chỉ:', error);
        }
      }
      if (!cancelled) setAddresses(next);
    })();
    return () => { cancelled = true; };
  }, [addressOwner]);

  // Hồ sơ mở shop: người mua thấy hồ sơ của mình, quản trị viên thấy toàn sàn. Làm mới định kỳ.
  const shopApplicationsPath = currentUser?.role === 'ADMIN'
    ? '/admin/shop-applications'
    : currentUser?.role === 'CUSTOMER' ? '/me/shop-applications' : null;
  const [shopApplicationState, setShopApplicationState] = useState<{ path: string | null; list: ShopApplication[] }>(
    { path: null, list: [] });
  const pendingShops = shopApplicationsPath && shopApplicationState.path === shopApplicationsPath
    ? shopApplicationState.list : [];
  const shopApplicationsVersion = useRef(0);

  const loadShopApplications = React.useCallback(async (path: string) => {
    const version = ++shopApplicationsVersion.current;
    const { applications } = await coreApi<{ applications: ShopApplicationDto[] }>(path);
    if (version !== shopApplicationsVersion.current) return;
    setShopApplicationState({ path, list: applications.map(toShopApplication) });
    // Hồ sơ của mình vừa được duyệt: nạp lại tài khoản để nhận quyền SELLER và thông tin gian hàng.
    if (path === '/me/shop-applications' && applications.some(a => a.status === 'APPROVED')) {
      const { user } = await coreApi<{ user: UserDto }>('/auth/me');
      if (user.role === 'SELLER') setCurrentUser(await loadUiUser(user));
    }
  }, []);

  useEffect(() => {
    if (!shopApplicationsPath) return;
    let active = true;
    const tick = () => loadShopApplications(shopApplicationsPath).catch(error => {
      if (active) console.warn('Không tải được hồ sơ mở shop:', error);
    });
    tick();
    const timer = setInterval(tick, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [shopApplicationsPath, loadShopApplications]);

  // Dọn dữ liệu mà các bản trước lưu ở trình duyệt (thông tin đăng nhập, đơn hàng, nhật ký đơn).
  useEffect(() => {
    try {
      for (const key of ['nextshop_auth_email', 'nextshop_buyer_orders', 'nextshop_order_ops', 'nextshop_user_addresses',
        'nextshop_user_reviews', 'nextshop_live_chat_conversations']) localStorage.removeItem(key);
      sessionStorage.removeItem('nextshop_auth_email');
      sessionStorage.removeItem('nextshop_auth_user');
    } catch {
      // Bộ nhớ trình duyệt bị chặn: bỏ qua.
    }
  }, []);

  // Đơn mua của người đang đăng nhập; làm mới định kỳ để thấy shop cập nhật trạng thái.
  const [orderState, setOrderState] = useState<{ owner: string | null; orders: BuyerOrder[] }>({ owner: null, orders: [] });
  const orderOwner = currentUser?.id ?? null;
  const buyerOrdersLoaded = !!orderOwner && orderState.owner === orderOwner;
  const buyerOrders = buyerOrdersLoaded ? orderState.orders : [];

  useEffect(() => {
    if (!orderOwner) return;
    let active = true;
    const load = async () => {
      try {
        const { orders } = await coreApi<{ orders: OrderDto[] }>('/me/orders');
        if (active) setOrderState({ owner: orderOwner, orders: orders.map(toUiOrder) });
      } catch (error) {
        if (active) console.warn('Không tải được đơn hàng:', error);
      }
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [orderOwner]);

  /** Ghép các đơn server vừa trả về vào danh sách (đơn mới lên đầu). */
  const mergeOrders = (orders: BuyerOrder[]) => {
    setOrderState(prev => {
      const base = prev.owner === orderOwner ? prev.orders : [];
      const fresh = new Map(orders.map(order => [order.id, order]));
      return {
        owner: orderOwner,
        orders: [...orders.filter(order => !base.some(o => o.id === order.id)), ...base.map(o => fresh.get(o.id) ?? o)],
      };
    });
  };

  const placeOrder = async (request: CheckoutRequest): Promise<BuyerOrder[]> => {
    let { checkout } = await coreApi<{ checkout: CheckoutDto }>('/orders/checkout', { method: 'POST', body: request });
    // Kho giữ hàng bất đồng bộ (thường dưới 1 giây): hỏi lại kết quả, tối đa khoảng 20 giây.
    for (let waited = 0; checkout.status === 'PROCESSING' && waited < 20_000; waited += 500) {
      await new Promise(resolve => setTimeout(resolve, 500));
      ({ checkout } = await coreApi<{ checkout: CheckoutDto }>(`/me/checkouts/${encodeURIComponent(checkout.id)}`));
    }
    if (checkout.status === 'REJECTED') {
      throw new CoreApiError(409, checkout.error?.code ?? 'CHECKOUT_REJECTED',
        checkout.error?.message ?? 'Không đặt được hàng. Vui lòng thử lại.');
    }
    const placed = checkout.orders.map(toUiOrder);
    mergeOrders(placed);
    return placed;
  };

  const payCheckout = async (checkoutId: string): Promise<BuyerOrder[]> => {
    const { checkout } = await coreApi<{ checkout: CheckoutDto }>(
      `/me/checkouts/${encodeURIComponent(checkoutId)}/pay`, { method: 'POST' });
    const paid = checkout.orders.map(toUiOrder);
    mergeOrders(paid);
    return paid;
  };

  const cancelOrder = async (orderId: string) => {
    const { order } = await coreApi<{ order: OrderDto }>(`/me/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' });
    mergeOrders([toUiOrder(order)]);
  };

  const confirmReceived = async (orderId: string) => {
    const { order } = await coreApi<{ order: OrderDto }>(`/me/orders/${encodeURIComponent(orderId)}/received`, { method: 'POST' });
    mergeOrders([toUiOrder(order)]);
  };

  const requestReturn: AuthContextType['requestReturn'] = async (orderId, input) => {
    const { order } = await coreApi<{ order: OrderDto }>(`/me/orders/${encodeURIComponent(orderId)}/returns`, {
      method: 'POST', body: input,
    });
    mergeOrders([toUiOrder(order)]);
  };

  // ---- Sổ địa chỉ (core API) ----
  // Các hàm ném CoreApiError khi server từ chối; nơi gọi hiển thị error.message.

  /** Ghi danh sách địa chỉ server trả về và trả lại để nơi gọi dùng tiếp. */
  const applyServerAddresses = (list: AddressDto[]) => {
    const next = list.map(toUiAddress);
    setAddresses(next);
    return next;
  };

  const addShippingAddress = async (newAddr: Omit<ShippingAddress, 'id'>): Promise<ShippingAddress> => {
    const previousIds = new Set(addresses.map(a => a.id));
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>('/me/addresses', {
      method: 'POST', body: toAddressInput(newAddr),
    });
    const next = applyServerAddresses(list);
    return next.find(a => !previousIds.has(a.id)) ?? next[next.length - 1];
  };

  const updateShippingAddress = async (updatedAddr: ShippingAddress) => {
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(updatedAddr.id)}`, { method: 'PUT', body: toAddressInput(updatedAddr) });
    applyServerAddresses(list);
  };

  const deleteShippingAddress = async (id: string) => {
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyServerAddresses(list);
  };

  const setDefaultAddress = async (id: string) => {
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(id)}/default`, { method: 'POST' });
    applyServerAddresses(list);
  };

  const login = async (email: string, password: string, remember = true): Promise<User> => {
    const { user } = await coreApi<{ user: UserDto }>('/auth/login', { method: 'POST', body: { email, password, remember } });
    authChanged.current = true;
    const uiUser = await loadUiUser(user);
    setCurrentUser(uiUser);
    return uiUser;
  };

  const register = async (email: string, password: string, name?: string): Promise<User> => {
    const { user } = await coreApi<{ user: UserDto }>('/auth/register', {
      method: 'POST', body: { email, password, ...(name ? { name } : {}) },
    });
    authChanged.current = true;
    const uiUser = toUiUser(user);
    setCurrentUser(uiUser);
    return uiUser;
  };

  const logout = async () => {
    try {
      await coreApi('/auth/logout', { method: 'POST' });
    } catch {
      notify.error('Không thể đăng xuất. Vui lòng thử lại.');
      return;
    }
    authChanged.current = true;
    setIsSessionKnown(true);
    setCurrentUser(null);
  };

  const submitShopRegistration = async (data: ShopRegistrationRequest) => {
    if (!currentUser) throw new CoreApiError(401, 'LOGIN_REQUIRED', 'Vui lòng đăng nhập để đăng ký mở shop.');
    await coreApi('/shop-applications', { method: 'POST', body: data });
    await loadShopApplications('/me/shop-applications');
  };

  const approveShop = async (applicationId: string) => {
    await coreApi(`/admin/shop-applications/${encodeURIComponent(applicationId)}/approve`, { method: 'POST' });
    await loadShopApplications('/admin/shop-applications');
  };

  const rejectShop = async (applicationId: string, reason?: string) => {
    await coreApi(`/admin/shop-applications/${encodeURIComponent(applicationId)}/reject`, {
      method: 'POST', body: reason ? { reason } : {},
    });
    await loadShopApplications('/admin/shop-applications');
  };

  const reloadUser = async () => {
    const { user } = await coreApi<{ user: UserDto }>('/auth/me');
    setCurrentUser(await loadUiUser(user));
  };

  // Cập nhật tên và số điện thoại. Đổi email đi qua link xác nhận (xem ChangeEmailForm).
  const updateUserProfile = async (data: { name?: string; phone?: string }) => {
    if (!currentUser) throw new CoreApiError(401, 'UNAUTHORIZED', 'Bạn cần đăng nhập.');
    const { user } = await coreApi<{ user: UserDto }>('/me', {
      method: 'PATCH', body: { name: data.name, phone: data.phone || null },
    });
    setCurrentUser(await loadUiUser(user));
  };

  return (
    <AuthContext.Provider value={{
      currentUser,
      isAuthLoaded,
      sessionUserId,
      login,
      register,
      logout,
      pendingShops,
      submitShopRegistration,
      approveShop,
      rejectShop,
      addresses,
      addShippingAddress,
      updateShippingAddress,
      deleteShippingAddress,
      setDefaultAddress,
      buyerOrders,
      buyerOrdersLoaded,
      reloadUser,
      updateUserProfile,
      placeOrder,
      payCheckout,
      cancelOrder,
      confirmReceived,
      requestReturn
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
