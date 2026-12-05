'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { AddressDto, UserDto } from '@nextshop/contracts';
import { User, ShopRegistrationRequest, ShippingAddress, BuyerOrder, CartItem } from '@/types';

import { DEMO_BUYER_ORDERS, DEMO_SHOP_APPLICATIONS, INITIAL_USERS } from '@/data/demo-accounts';
import { CoreApiError, coreApi, toAddressInput, toUiAddress, toUiUser } from '@/lib/core-api';
import { recordOrderEvent } from '@/utils/order-ops';
export { INITIAL_USERS } from '@/data/demo-accounts';

// Tài khoản Google đăng nhập qua /api/auth/google (phiên trong bộ nhớ của Next.js), chưa có trong core.
// Với các tài khoản này, sổ địa chỉ vẫn lưu ở trình duyệt cho đến khi chuyển đăng nhập Google sang core.
const isGoogleUser = (user: User | null) => !!user?.id.startsWith('google:');
const LOCAL_ADDRESSES_KEY = 'nextshop_user_addresses';

interface AuthContextType {
  currentUser: User | null;
  isAuthLoaded: boolean;
  /** Ném CoreApiError (message hiển thị được) khi sai thông tin hoặc lỗi mạng. */
  login: (email: string, password: string) => Promise<User>;
  register: (email: string, password: string, name?: string) => Promise<User>;
  logout: () => Promise<void>;
  pendingShops: Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }>;
  submitShopRegistration: (data: ShopRegistrationRequest) => void;
  approveShop: (shopId: string) => void;
  rejectShop: (shopId: string) => void;
  // Quản lý Sổ địa chỉ Người Mua
  addresses: ShippingAddress[];
  addShippingAddress: (addr: Omit<ShippingAddress, 'id'>) => Promise<ShippingAddress>;
  updateShippingAddress: (addr: ShippingAddress) => Promise<void>;
  deleteShippingAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
  // Quản lý Đơn mua hàng của Người Mua
  buyerOrders: BuyerOrder[];
  updateUserProfile: (data: { name?: string; phone?: string; email?: string }) => Promise<void>;
  updateOrderStatus: (orderId: string, newStatus: BuyerOrder['status']) => void;
  createBuyerOrder: (orderData: {
    items: CartItem[];
    totalPrice: number;
    shippingFee: number;
    taxFee?: number;
    voucherCode?: string;
    voucherDiscount?: number;
    finalPrice: number;
    paymentMethod: 'COD' | 'VIETQR' | 'CARD';
    shippingAddress: ShippingAddress;
  }) => BuyerOrder;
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

  // Khôi phục phiên: ưu tiên phiên của core, sau đó đến phiên Google cũ.
  useEffect(() => {
    let mounted = true;
    (async () => {
      let user: User | null = null;
      try {
        user = toUiUser((await coreApi<{ user: UserDto }>('/auth/me')).user);
      } catch {
        try {
          const response = await fetch('/api/auth/google?action=session', {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          });
          if (response.ok) user = (await response.json()).user ?? null;
        } catch {
          // Không có phiên nào: khách chưa đăng nhập.
        }
      }
      if (mounted && user && !authChanged.current) setCurrentUser(user);
      if (mounted) setIsAuthLoaded(true);
    })();
    return () => { mounted = false; };
  }, []);

  // Tải sổ địa chỉ theo người đang đăng nhập.
  const addressOwner = currentUser ? `${isGoogleUser(currentUser) ? 'local' : 'core'}:${currentUser.id}` : null;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: ShippingAddress[] = [];
      if (addressOwner?.startsWith('local:')) {
        try {
          const saved = JSON.parse(localStorage.getItem(LOCAL_ADDRESSES_KEY) ?? '[]');
          if (Array.isArray(saved)) next = saved;
        } catch {
          // Dữ liệu hỏng: coi như sổ địa chỉ trống.
        }
      } else if (addressOwner) {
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

  // Quản lý Lịch sử đơn hàng của người mua
  const [buyerOrders, setBuyerOrders] = useState<BuyerOrder[]>(DEMO_BUYER_ORDERS);
  
  // Danh sách hồ sơ xin mở shop đang chờ duyệt
  const [pendingShops, setPendingShops] = useState<Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }>>(DEMO_SHOP_APPLICATIONS);

  // Load đơn hàng khi khởi động
  useEffect(() => {
    try {
      // Dọn thông tin đăng nhập cũ mà các bản trước lưu ở trình duyệt.
      localStorage.removeItem('nextshop_auth_email');
      sessionStorage.removeItem('nextshop_auth_email');
      sessionStorage.removeItem('nextshop_auth_user');

      // Load đơn hàng từ Server API (đồng bộ xuyên thiết bị qua .orders_data.json)
      const fetchServerOrders = async () => {
        try {
          const res = await fetch('/api/orders');
          const data = await res.json();
          if (data.success && Array.isArray(data.orders)) {
            setBuyerOrders(data.orders);
            localStorage.setItem('nextshop_buyer_orders', JSON.stringify(data.orders));
            return;
          }
        } catch {
          // Fallback về localStorage nếu API chưa sẵn sàng
        }
        const savedOrders = localStorage.getItem('nextshop_buyer_orders');
        if (savedOrders) {
          const parsed = JSON.parse(savedOrders);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setBuyerOrders(parsed);
          }
        }
      };
      fetchServerOrders();
    } catch {
      // Bỏ qua lỗi parsing localStorage
    }
  }, []);

  // Lắng nghe đơn hàng mới từ server API theo chu kỳ 3 giây để đồng bộ tức thì xuyên thiết bị
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/orders');
        const data = await res.json();
        if (data.success && Array.isArray(data.orders)) {
          setBuyerOrders(prev => {
            if (JSON.stringify(prev) !== JSON.stringify(data.orders)) {
              return data.orders;
            }
            return prev;
          });
        }
      } catch {
        // Ignored
      }
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  // ---- Sổ địa chỉ: core API cho tài khoản thường, localStorage cho tài khoản Google ----
  // Các hàm ném CoreApiError khi server từ chối; nơi gọi hiển thị error.message.

  const saveLocalAddresses = (newList: ShippingAddress[]) => {
    setAddresses(newList);
    try {
      localStorage.setItem(LOCAL_ADDRESSES_KEY, JSON.stringify(newList));
    } catch {
      // Hết dung lượng hoặc bị chặn: vẫn giữ trong bộ nhớ.
    }
  };

  /** Ghi danh sách địa chỉ server trả về và trả lại để nơi gọi dùng tiếp. */
  const applyServerAddresses = (list: AddressDto[]) => {
    const next = list.map(toUiAddress);
    setAddresses(next);
    return next;
  };

  const addShippingAddress = async (newAddr: Omit<ShippingAddress, 'id'>): Promise<ShippingAddress> => {
    if (isGoogleUser(currentUser)) {
      const fullItem: ShippingAddress = { ...newAddr, id: `addr-${Date.now()}` };
      if (fullItem.isDefault || addresses.length === 0) {
        fullItem.isDefault = true;
        saveLocalAddresses([fullItem, ...addresses.map(a => ({ ...a, isDefault: false }))]);
      } else {
        saveLocalAddresses([...addresses, fullItem]);
      }
      return fullItem;
    }
    const previousIds = new Set(addresses.map(a => a.id));
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>('/me/addresses', {
      method: 'POST', body: toAddressInput(newAddr),
    });
    const next = applyServerAddresses(list);
    return next.find(a => !previousIds.has(a.id)) ?? next[next.length - 1];
  };

  const updateShippingAddress = async (updatedAddr: ShippingAddress) => {
    if (isGoogleUser(currentUser)) {
      let updatedList = addresses.map(a => a.id === updatedAddr.id ? updatedAddr : a);
      if (updatedAddr.isDefault) {
        updatedList = updatedList.map(a => a.id === updatedAddr.id ? a : { ...a, isDefault: false });
      }
      saveLocalAddresses(updatedList);
      return;
    }
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(updatedAddr.id)}`, { method: 'PUT', body: toAddressInput(updatedAddr) });
    applyServerAddresses(list);
  };

  const deleteShippingAddress = async (id: string) => {
    if (isGoogleUser(currentUser)) {
      const filtered = addresses.filter(a => a.id !== id);
      // Nếu xóa mất địa chỉ mặc định, gán địa chỉ đầu tiên còn lại làm mặc định
      if (filtered.length > 0 && !filtered.some(a => a.isDefault)) {
        filtered[0] = { ...filtered[0], isDefault: true };
      }
      saveLocalAddresses(filtered);
      return;
    }
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyServerAddresses(list);
  };

  const setDefaultAddress = async (id: string) => {
    if (isGoogleUser(currentUser)) {
      saveLocalAddresses(addresses.map(a => ({ ...a, isDefault: a.id === id })));
      return;
    }
    const { addresses: list } = await coreApi<{ addresses: AddressDto[] }>(
      `/me/addresses/${encodeURIComponent(id)}/default`, { method: 'POST' });
    applyServerAddresses(list);
  };

  // Tạo đơn hàng mới cho Người mua
  const createBuyerOrder = (orderData: {
    items: CartItem[];
    totalPrice: number;
    shippingFee: number;
    taxFee?: number;
    voucherCode?: string;
    voucherDiscount?: number;
    finalPrice: number;
    paymentMethod: 'COD' | 'VIETQR' | 'CARD';
    shippingAddress: ShippingAddress;
  }): BuyerOrder => {
    const newOrder: BuyerOrder = {
      ...orderData,
      id: `ord-${Date.now()}`,
      orderNumber: `NX-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'PENDING',
      createdAt: 'Vừa xong',
      deliveryEstimate: 'NextPass Hỏa Tốc: Dự kiến giao trong 2 giờ'
    };

    recordOrderEvent(newOrder.id, 'CREATED', 'Đặt hàng thành công', 'BUYER');

    const updatedOrders = [newOrder, ...buyerOrders];
    setBuyerOrders(updatedOrders);
    try {
      localStorage.setItem('nextshop_buyer_orders', JSON.stringify(updatedOrders));
    } catch {
      // Ignored
    }

    // Gửi lên server API để lưu trữ bền vững và đồng bộ sang tất cả thiết bị
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: newOrder })
    }).catch(err => console.error('Lỗi lưu đơn hàng lên server:', err));

    return newOrder;
  };

  const updateOrderStatus = (orderId: string, newStatus: BuyerOrder['status']) => {
    const updated = buyerOrders.map(o => o.id === orderId ? { ...o, status: newStatus } : o);
    setBuyerOrders(updated);
    try {
      localStorage.setItem('nextshop_buyer_orders', JSON.stringify(updated));
    } catch {
      // Ignored
    }

    // Gửi cập nhật trạng thái lên server API
    fetch('/api/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status: newStatus })
    }).catch(err => console.error('Lỗi cập nhật trạng thái đơn lên server:', err));
  };

  const login = async (email: string, password: string): Promise<User> => {
    const { user } = await coreApi<{ user: UserDto }>('/auth/login', { method: 'POST', body: { email, password } });
    authChanged.current = true;
    const uiUser = toUiUser(user);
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
      if (isGoogleUser(currentUser)) {
        const response = await fetch('/api/auth/google?action=logout', { method: 'POST' });
        if (!response.ok) throw new Error('Logout failed');
      } else {
        await coreApi('/auth/logout', { method: 'POST' });
      }
    } catch {
      window.alert('Không thể đăng xuất. Vui lòng thử lại.');
      return;
    }
    authChanged.current = true;
    setCurrentUser(null);
    try {
      sessionStorage.removeItem('nextshop_current_view');
    } catch {
      // Ignored
    }
  };

  const submitShopRegistration = (data: ShopRegistrationRequest) => {
    const newReq = {
      ...data,
      id: `req-${Date.now()}`,
      userEmail: currentUser?.email || 'customer@nextshop.vn',
      status: 'PENDING' as const,
      createdAt: 'Vừa xong'
    };
    setPendingShops(prev => [newReq, ...prev]);
  };

  const approveShop = (shopId: string) => {
    setPendingShops(prev => prev.map(s => {
      if (s.id === shopId) {
        // Nâng cấp quyền tài khoản người dùng đó thành SELLER
        const targetEmail = s.userEmail;
        if (INITIAL_USERS[targetEmail]) {
          INITIAL_USERS[targetEmail].role = 'SELLER';
          INITIAL_USERS[targetEmail].shopInfo = {
            shopName: s.shopName,
            description: s.description || '',
            category: s.category,
            pickupAddress: s.address,
            openTime: s.openTime || '08:00',
            closeTime: s.closeTime || '22:00',
            isApproved: true,
            rating: 5.0,
            joinedDate: 'Vừa kích hoạt'
          };
          // Nếu user đang đăng nhập chính là người này, cập nhật role ngay
          if (currentUser?.id === INITIAL_USERS[targetEmail].id) {
            setCurrentUser({ ...INITIAL_USERS[targetEmail] });
          }
        }
        return { ...s, status: 'APPROVED' as const };
      }
      return s;
    }));
  };

  const rejectShop = (shopId: string) => {
    setPendingShops(prev => prev.map(s => s.id === shopId ? { ...s, status: 'REJECTED' as const } : s));
  };

  // Cập nhật thông tin hồ sơ cá nhân
  // Cập nhật thông tin hồ sơ cá nhân. Đổi email cần xác minh nên chưa hỗ trợ.
  const updateUserProfile = async (data: { name?: string; phone?: string; email?: string }) => {
    if (!currentUser) throw new CoreApiError(401, 'UNAUTHORIZED', 'Bạn cần đăng nhập.');
    if (data.email !== undefined && data.email !== currentUser.email) {
      throw new CoreApiError(400, 'EMAIL_CHANGE_UNSUPPORTED', 'Chưa hỗ trợ đổi email. Các thay đổi khác chưa được lưu.');
    }
    if (isGoogleUser(currentUser)) {
      setCurrentUser({ ...currentUser, name: data.name ?? currentUser.name, phone: data.phone ?? currentUser.phone });
      return;
    }
    const { user } = await coreApi<{ user: UserDto }>('/me', {
      method: 'PATCH', body: { name: data.name, phone: data.phone || null },
    });
    setCurrentUser(toUiUser(user));
  };

  return (
    <AuthContext.Provider value={{
      currentUser,
      isAuthLoaded,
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
      updateUserProfile,
      updateOrderStatus,
      createBuyerOrder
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
