import type { BuyerOrder, ShippingAddress, User, ShopRegistrationRequest } from '@/types';

// Danh sách địa chỉ giao hàng mẫu ban đầu
export const DEFAULT_SHIPPING_ADDRESSES: ShippingAddress[] = [
  {
    id: 'addr-01',
    receiverName: 'Nguyễn Văn Mua',
    phone: '0988 123 456',
    addressLine: 'Số 18, Ngõ 86 Cầu Giấy',
    ward: 'Phường Quan Hoa',
    district: 'Quận Cầu Giấy',
    city: 'Hà Nội',
    label: 'NHÀ RIÊNG',
    isDefault: true
  },
  {
    id: 'addr-02',
    receiverName: 'Nguyễn Văn Mua (Văn Phòng Tech)',
    phone: '0912 345 678',
    addressLine: 'Tầng 5, Tòa Nhà Keangnam Landmark 72, Đường Phạm Hùng',
    ward: 'Phường Mễ Trì',
    district: 'Quận Nam Từ Liêm',
    city: 'Hà Nội',
    label: 'CƠ QUAN',
    isDefault: false
  }
];

// Danh sách tài khoản mặc định của hệ thống (Mật khẩu chuẩn: 123456)
export const INITIAL_USERS: Record<string, User> = {
  'admin@nextshop.vn': {
    id: 'usr-admin-01',
    name: 'Quản Trị Viên Tối Cao',
    email: 'admin@nextshop.vn',
    password: '123456',
    role: 'ADMIN',
    phone: '0901 888 999'
  },
  'seller@nextshop.vn': {
    id: 'usr-seller-01',
    name: 'Shop Gia Dụng Việt',
    email: 'seller@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0912 888 777',
    shopInfo: {
      shopName: 'Gia Dụng Thông Minh Việt',
      category: 'Gia Dụng & Bếp',
      isApproved: true,
      rating: 4.9,
      joinedDate: '10/11/2026'
    }
  },
  'fashion@nextshop.vn': {
    id: 'usr-seller-02',
    name: 'NextStreet Fashion Store',
    email: 'fashion@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0933 666 888',
    shopInfo: {
      shopName: 'NextStreet Fashion Official',
      category: 'Thời Trang & Sneaker',
      isApproved: true,
      rating: 4.95,
      joinedDate: '12/11/2026'
    }
  },
  'thoitrang@nextshop.vn': {
    id: 'usr-seller-02',
    name: 'NextStreet Fashion Store',
    email: 'thoitrang@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0933 666 888',
    shopInfo: {
      shopName: 'NextStreet Fashion Official',
      category: 'Thời Trang & Sneaker',
      isApproved: true,
      rating: 4.95,
      joinedDate: '12/11/2026'
    }
  },
  'tech@nextshop.vn': {
    id: 'usr-seller-03',
    name: 'TechZone Phụ Kiện Store',
    email: 'tech@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0977 111 222',
    shopInfo: {
      shopName: 'TechZone Phụ Kiện & Điện Tử',
      category: 'Điện Tử & Thiết Bị Số',
      isApproved: true,
      rating: 5.0,
      joinedDate: '15/11/2026'
    }
  },
  'dientu@nextshop.vn': {
    id: 'usr-seller-03',
    name: 'TechZone Phụ Kiện Store',
    email: 'dientu@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0977 111 222',
    shopInfo: {
      shopName: 'TechZone Phụ Kiện & Điện Tử',
      category: 'Điện Tử & Thiết Bị Số',
      isApproved: true,
      rating: 5.0,
      joinedDate: '15/11/2026'
    }
  },
  'travel@nextshop.vn': {
    id: 'usr-seller-04',
    name: 'NextTravel Balo Store',
    email: 'travel@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0944 555 333',
    shopInfo: {
      shopName: 'NextTravel Balo & Tiện Ích',
      category: 'Balo, Túi Xách & Phụ Kiện',
      isApproved: true,
      rating: 4.85,
      joinedDate: '18/11/2026'
    }
  },
  'phukien@nextshop.vn': {
    id: 'usr-seller-04',
    name: 'NextTravel Balo Store',
    email: 'phukien@nextshop.vn',
    password: '123456',
    role: 'SELLER',
    phone: '0944 555 333',
    shopInfo: {
      shopName: 'NextTravel Balo & Tiện Ích',
      category: 'Balo, Túi Xách & Phụ Kiện',
      isApproved: true,
      rating: 4.85,
      joinedDate: '18/11/2026'
    }
  },
  'customer@nextshop.vn': {
    id: 'usr-cust-01',
    name: 'Nguyễn Văn Mua',
    email: 'customer@nextshop.vn',
    password: '123456',
    role: 'CUSTOMER',
    phone: '0988 123 456',
    savedAddresses: DEFAULT_SHIPPING_ADDRESSES
  }
};

export const DEMO_BUYER_ORDERS: BuyerOrder[] = [
  {
    id: 'ord-init-01',
    orderNumber: 'NX-2026-7842',
    items: [
      {
        product: {
          id: 'shopee-philips-hd9280',
          title: 'Nồi Chiên Không Dầu Điện Tử Philips 6.5L HD9280/90 [Chính Hãng]',
          slug: 'noi-chien-khong-dau-philips-6-5l',
          brand: 'Philips',
          category: 'giadung',
          categoryName: 'Gia Dụng & Bếp',
          price: 1890000,
          originalPrice: 2850000,
          rating: 0,
          reviewsCount: 0,
          reviews: [],
          icon: 'kitchen',
          image: 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=600&q=80',
          inStock: true,
          deliveryTime: 'Giao hỏa tốc 2 giờ',
          bulletPoints: ['Dung tích cực lớn 6.5L', 'Công nghệ Rapid Air giảm 90% dầu mỡ']
        },
        quantity: 1,
        selectedVariant: 'Bản Tiêu Chuẩn 6.5L'
      }
    ],
    totalPrice: 1890000,
    shippingFee: 0,
    taxFee: 0,
    finalPrice: 1890000,
    paymentMethod: 'COD',
    shippingAddress: DEFAULT_SHIPPING_ADDRESSES[0],
    status: 'DELIVERED',
    createdAt: '12/11/2026 09:30',
    deliveryEstimate: 'Đã giao thành công lúc 11:25 ngày 12/11/2026'
  }
];

export const DEMO_SHOP_APPLICATIONS: Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }> = [
  {
    id: 'req-01',
    userEmail: 'customer@nextshop.vn',
    shopName: 'Thời Trang NextStreet Hub',
    description: 'Chuyên cung cấp quần áo streetwear, áo thun unisex và phụ kiện thời trang giới trẻ chất lượng cao.',
    category: 'thoitrang',
    phone: '0988 777 666',
    taxOrId: '0109988776',
    address: 'Số 25, Phố Huế, Hoàn Kiếm, Hà Nội',
    openTime: '08:30',
    closeTime: '21:30',
    status: 'PENDING',
    createdAt: 'Hôm nay, 11:30'
  }
];
