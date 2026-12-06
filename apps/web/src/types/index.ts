import type { OrderEventDto, ReturnDto } from '@nextshop/contracts';

export type UserRole = 'CUSTOMER' | 'SELLER' | 'ADMIN';

/** AWAITING_PAYMENT: đơn trả trước (VietQR, thẻ) chờ người mua thanh toán; quá hạn thì tự hủy. */
export type OrderStatus = 'AWAITING_PAYMENT' | 'PENDING' | 'PACKING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface ShippingAddress {
  id: string;
  receiverName: string;
  phone: string;
  addressLine: string; // Số nhà, tên đường, ngõ, tòa nhà
  ward: string;        // Phường / Xã
  district: string;    // Quận / Huyện
  city: string;        // Tỉnh / Thành phố
  label: 'NHÀ RIÊNG' | 'CƠ QUAN' | 'KHÁC';
  isDefault: boolean;
}

export interface BuyerOrder {
  id: string;
  orderNumber: string;
  items: CartItem[];
  totalPrice: number;
  shippingFee: number;
  taxFee?: number;
  voucherDiscount?: number;
  voucherCode?: string;
  /** Phí sàn (%) chốt lúc đặt và số tiền phí sàn của đơn. */
  commissionRate?: number;
  commissionFee?: number;
  finalPrice: number;
  paymentMethod: 'COD' | 'VIETQR' | 'CARD';
  shippingAddress: ShippingAddress;
  status: OrderStatus;
  /** Chuỗi thời gian đã định dạng để hiển thị. */
  createdAt: string;
  deliveryEstimate: string;
  // Các trường do core API trả về (mỗi đơn thuộc một shop).
  sellerId?: string;
  shopName?: string;
  /** Thời điểm đặt dạng ISO. */
  placedAt?: string;
  /** Lần đặt hàng chứa đơn này (thanh toán theo lần đặt). */
  checkoutId?: string;
  /** Hạn thanh toán dạng ISO của đơn đang chờ thanh toán. */
  paymentDueAt?: string;
  note?: string;
  events?: OrderEventDto[];
  returns?: ReturnDto[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  phone?: string;
  avatar?: string;
  savedAddresses?: ShippingAddress[];
  shopInfo?: {
    shopName: string;
    description?: string;
    category: string;
    pickupAddress?: string;
    openTime?: string;
    closeTime?: string;
    isApproved: boolean;
    rating: number;
    joinedDate: string;
  };
}

export interface ProductReview {
  id: string;
  /** Người viết (có khi lấy từ core), để biết người dùng hiện tại đã đánh giá chưa. */
  userId?: string;
  userName: string;
  userEmail?: string;
  rating: number;
  comment: string;
  createdAt: string;
  isVerifiedBuyer?: boolean;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  brand: string;
  category: 'giadung' | 'thoitrang' | 'dientu' | 'phukien';
  categoryName: string;
  price: number;
  originalPrice?: number;
  rating: number;
  reviewsCount: number;
  reviews?: ProductReview[];
  soldCountMonth?: string;
  isBestSeller?: boolean;
  isNextChoice?: boolean;
  icon: string;
  image?: string;
  gallery?: string[];
  shopeeMall?: boolean;
  inStock: boolean;
  stockQuantity?: number;
  /** Ngưỡng cảnh báo tồn kho thấp do người bán đặt. */
  lowStockThreshold?: number;
  deliveryTime: string;
  bulletPoints: string[];
  specifications?: { label: string; value: string }[];
  fullDescription?: string;
  sourcePlatform?: 'Shopee' | 'NextShop';
  sellerId?: string;
  shopName?: string;
  variants?: {
    name: string;
    options: { label: string; price: number }[];
  };
  isSponsored?: boolean;
  boostBudgetDaily?: number;
  isFlashSale?: boolean;
  flashSalePrice?: number;
  flashSaleSlot?: string;
  /** Số suất giá flash sale còn lại (không có: không giới hạn). */
  flashSaleRemaining?: number;
}

export interface ShopVoucher {
  id: string;
  code: string;
  title: string;
  discountType: 'FIXED' | 'PERCENT' | 'FREESHIP';
  discountValue: number;
  minOrderValue: number;
  maxDiscountAmount?: number;
  freeshipMaxAmount?: number;
  usageLimit: number;
  usedCount: number;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'EXPIRED' | 'PAUSED';
  shopName?: string;
}

export interface FlashSaleRequest {
  id: string;
  shopName: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  slotName: string;
  originalPrice: number;
  discountPercent: number;
  flashPrice: number;
  quantityCommitted: number;
  soldCount: number;
  /** ENDED: đã bán hết suất hoặc quản trị viên dừng. */
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ENDED';
  rejectReason?: string;
  sellerId?: string;
  createdAt: string;
}

export interface PromotionCampaign {
  id: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  type: 'BOOST_TOP' | 'FLASH_SALE';
  budgetDaily?: number;
  spentAmount: number;
  impressionsCount: number;
  clicksCount: number;
  ordersCount: number;
  revenue: number;
  status: 'ACTIVE' | 'PAUSED' | 'SCHEDULED' | 'PENDING';
  startDate: string;
  flashSaleSlot?: string;
  flashSalePrice?: number;
  sellerId?: string;
  shopName?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedVariant?: string;
}

export interface SellerOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  addressLabel?: 'NHÀ RIÊNG' | 'CƠ QUAN' | 'KHÁC';
  customerNote?: string;
  productTitle: string;
  productImage?: string;
  variant?: string;
  quantity: number;
  unitPrice?: number;
  totalPrice: number;
  shippingFee?: number;
  taxFee?: number;
  finalPrice?: number;
  status: OrderStatus;
  orderDate: string;
  paymentMethod?: 'COD' | 'VIETQR' | 'CARD';
  paymentStatus?: 'PAID' | 'UNPAID';
  shippingCarrier?: string;
  trackingCode?: string;
  items?: Array<{
    title: string;
    image?: string;
    quantity: number;
    price: number;
    variant?: string;
  }>;
}

export interface ShopRegistrationRequest {
  shopName: string;
  description?: string;
  category: string;
  phone: string;
  taxOrId: string;
  address: string;
  openTime?: string;
  closeTime?: string;
}
