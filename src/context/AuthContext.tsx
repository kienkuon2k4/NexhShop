'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole, ShopRegistrationRequest, ShippingAddress, BuyerOrder, CartItem } from '@/types';

import { DEFAULT_SHIPPING_ADDRESSES, DEMO_BUYER_ORDERS, DEMO_SHOP_APPLICATIONS, INITIAL_USERS } from '@/data/demo-accounts';
import { recordOrderEvent } from '@/utils/order-ops';
export { INITIAL_USERS } from '@/data/demo-accounts';

interface AuthContextType {
  currentUser: User | null;
  isAuthLoaded: boolean;
  login: (email: string, role?: UserRole, password?: string) => boolean;
  logout: () => void;
  pendingShops: Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }>;
  submitShopRegistration: (data: ShopRegistrationRequest) => void;
  approveShop: (shopId: string) => void;
  rejectShop: (shopId: string) => void;
  // Quản lý Sổ địa chỉ Người Mua
  addresses: ShippingAddress[];
  addShippingAddress: (addr: Omit<ShippingAddress, 'id'>) => ShippingAddress;
  updateShippingAddress: (addr: ShippingAddress) => void;
  deleteShippingAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
  // Quản lý Đơn mua hàng của Người Mua
  buyerOrders: BuyerOrder[];
  updateUserProfile: (data: { name?: string; phone?: string; email?: string }) => void;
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
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const view = params.get('view');
        // Khi truy cập link trang web thuần (không có view param hoặc view === 'home'):
        // Mặc định luôn ở trạng thái CHƯA ĐĂNG NHẬP (null)
        if (!view || view === 'home') {
          return null;
        }

        // Nếu đang ở deep-link khác trong cùng session làm việc
        const savedEmail = sessionStorage.getItem('nextshop_auth_email');
        if (savedEmail && INITIAL_USERS[savedEmail]) {
          return INITIAL_USERS[savedEmail];
        }
      } catch {
        // Ignored
      }
    }
    // Mặc định khi truy cập link trang web: CHƯA ĐĂNG NHẬP (null)
    return null;
  });
  const [isAuthLoaded, setIsAuthLoaded] = useState(true);

  // Quản lý Sổ địa chỉ người mua
  const [addresses, setAddresses] = useState<ShippingAddress[]>(DEFAULT_SHIPPING_ADDRESSES);

  // Quản lý Lịch sử đơn hàng của người mua
  const [buyerOrders, setBuyerOrders] = useState<BuyerOrder[]>(DEMO_BUYER_ORDERS);
  
  // Danh sách hồ sơ xin mở shop đang chờ duyệt
  const [pendingShops, setPendingShops] = useState<Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }>>(DEMO_SHOP_APPLICATIONS);

  // Load session & dữ liệu từ storage khi khởi động
  useEffect(() => {
    try {
      // Dọn sạch mọi auto-login cũ còn sót trong localStorage
      localStorage.removeItem('nextshop_auth_email');

      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');

      // Khi truy cập link web thuần (không có view param hoặc view === 'home'):
      // Luôn đảm bảo ở trạng thái CHƯA ĐĂNG NHẬP
      if (!view || view === 'home') {
        sessionStorage.removeItem('nextshop_auth_email');
        sessionStorage.removeItem('nextshop_current_view');
        setCurrentUser(null);
      } else {
        const savedEmail = sessionStorage.getItem('nextshop_auth_email');
        if (savedEmail && INITIAL_USERS[savedEmail]) {
          setCurrentUser(INITIAL_USERS[savedEmail]);
        } else {
          setCurrentUser(null);
        }
      }

      // Load địa chỉ đã lưu
      const savedAddresses = localStorage.getItem('nextshop_user_addresses');
      if (savedAddresses) {
        const parsed = JSON.parse(savedAddresses);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAddresses(parsed);
        }
      }

      // Load đơn hàng đã lưu
      const savedOrders = localStorage.getItem('nextshop_buyer_orders');
      if (savedOrders) {
        const parsed = JSON.parse(savedOrders);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setBuyerOrders(parsed);
        }
      }
    } catch {
      // Bỏ qua lỗi parsing localStorage
    } finally {
      setIsAuthLoaded(true);
    }
  }, []);

  // Lưu addresses mỗi khi thay đổi
  const saveAddressesToStorage = (newList: ShippingAddress[]) => {
    setAddresses(newList);
    try {
      localStorage.setItem('nextshop_user_addresses', JSON.stringify(newList));
    } catch {
      // Ignored
    }
  };

  // Thêm địa chỉ mới
  const addShippingAddress = (newAddr: Omit<ShippingAddress, 'id'>): ShippingAddress => {
    const id = `addr-${Date.now()}`;
    const fullItem: ShippingAddress = { ...newAddr, id };

    let updatedList: ShippingAddress[];
    if (fullItem.isDefault || addresses.length === 0) {
      fullItem.isDefault = true;
      updatedList = [fullItem, ...addresses.map(a => ({ ...a, isDefault: false }))];
    } else {
      updatedList = [...addresses, fullItem];
    }

    saveAddressesToStorage(updatedList);
    return fullItem;
  };

  // Cập nhật địa chỉ
  const updateShippingAddress = (updatedAddr: ShippingAddress) => {
    let updatedList = addresses.map(a => a.id === updatedAddr.id ? updatedAddr : a);
    if (updatedAddr.isDefault) {
      updatedList = updatedList.map(a => a.id === updatedAddr.id ? a : { ...a, isDefault: false });
    }
    saveAddressesToStorage(updatedList);
  };

  // Xóa địa chỉ
  const deleteShippingAddress = (id: string) => {
    const filtered = addresses.filter(a => a.id !== id);
    // Nếu xóa mất địa chỉ mặc định, gán địa chỉ đầu tiên còn lại làm mặc định
    if (filtered.length > 0 && !filtered.some(a => a.isDefault)) {
      filtered[0].isDefault = true;
    }
    saveAddressesToStorage(filtered);
  };

  // Đặt làm địa chỉ mặc định
  const setDefaultAddress = (id: string) => {
    const updated = addresses.map(a => ({
      ...a,
      isDefault: a.id === id
    }));
    saveAddressesToStorage(updated);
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

    return newOrder;
  };

  const login = (email: string, role?: UserRole, password?: string): boolean => {
    let user = INITIAL_USERS[email];
    if (!user) {
      // Tạo user mới nếu email chưa có
      user = {
        id: `usr-${Date.now()}`,
        name: email.split('@')[0],
        email: email,
        password: password || '123456',
        role: role || 'CUSTOMER',
        phone: '0988 123 456'
      };
      INITIAL_USERS[email] = user;
    }
    setCurrentUser(user);
    try {
      sessionStorage.setItem('nextshop_auth_email', email);
    } catch {
      // Ignored
    }
    return true;
  };

  const logout = () => {
    setCurrentUser(null);
    try {
      sessionStorage.removeItem('nextshop_auth_email');
      sessionStorage.removeItem('nextshop_current_view');
      localStorage.removeItem('nextshop_auth_email');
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
            category: s.category,
            isApproved: true,
            rating: 5.0,
            joinedDate: 'Vừa kích hoạt'
          };
          // Nếu user đang đăng nhập chính là người này, cập nhật role ngay
          if (currentUser?.email === targetEmail) {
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
  const updateUserProfile = (data: { name?: string; phone?: string; email?: string }) => {
    setCurrentUser(prev => {
      if (!prev) return null;
      const updated = {
        ...prev,
        name: data.name !== undefined ? data.name : prev.name,
        phone: data.phone !== undefined ? data.phone : prev.phone,
        email: data.email !== undefined ? data.email : prev.email
      };
      if (INITIAL_USERS[prev.email]) {
        INITIAL_USERS[prev.email] = { ...INITIAL_USERS[prev.email], ...updated };
      }
      try {
        localStorage.setItem(`nextshop_user_${prev.id}`, JSON.stringify(updated));
      } catch {
        // Ignored
      }
      return updated;
    });
  };

  return (
    <AuthContext.Provider value={{
      currentUser,
      isAuthLoaded,
      login,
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
