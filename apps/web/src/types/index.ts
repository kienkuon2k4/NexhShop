import type { OrderEventDto, ProductVariants, ReturnDto, ShipmentDto } from '@nextshop/contracts';

export type UserRole = 'CUSTOMER' | 'SELLER' | 'ADMIN';

/** AWAITING_PAYMENT: đơn trả trước (VietQR, thẻ) chờ người mua thanh toán; quá hạn thì tự hủy. */
export type OrderStatus = 'AWAITING_PAYMENT' | 'PENDING' | 'PACKING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface ShippingAddress {
  id: string;
  receiverName: string;
  phone: string;
  addressLine: string; // Số nhà, tên đường, ngõ, tòa nhà
  ward: string;        // Phường / Xã
  district: string;    // Quận / Huyện của địa chỉ cũ, địa chỉ mới để trống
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
  voucherDiscount?: number;
  /** Phần mã giảm vào tiền hàng (không gồm giảm phí giao): tính tiền hoàn khi trả hàng. */
  goodsDiscount?: number;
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
  /** Thời điểm thanh toán dạng ISO của đơn trả trước. */
  paidAt?: string;
  /** Tiền hoàn khi đơn đã trả trước bị hủy; `refundedAt` null: đang chờ sàn hoàn. */
  refund?: { amount: number; refundedAt: string | null };
  /** Vận đơn; không có: chưa bàn giao vận chuyển (hoặc đơn cũ). */
  shipment?: ShipmentDto;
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
  /** Ảnh người mua đính kèm. */
  images?: string[];
  /** Câu trả lời của shop. */
  reply?: { content: string; at: string };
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
  /** Giá bán; sản phẩm có phân loại thì là giá phân loại thấp nhất. */
  price: number;
  originalPrice?: number;
  /** Điểm trung bình và số đánh giá thật của người mua (0 khi chưa có). */
  rating: number;
  reviewsCount: number;
  /** Số đã bán thật. */
  soldCount: number;
  /** Gian hàng chính hãng do sàn xác nhận. */
  isMall: boolean;
  image?: string;
  gallery?: string[];
  inStock: boolean;
  stockQuantity?: number;
  /** Ngưỡng cảnh báo tồn kho thấp do người bán đặt. */
  lowStockThreshold?: number;
  bulletPoints: string[];
  specifications?: { label: string; value: string }[];
  fullDescription?: string;
  sellerId?: string;
  shopName?: string;
  /** Phân loại (size, màu...); mỗi phân loại một giá và một tồn kho. */
  variants?: ProductVariants;
  isSponsored?: boolean;
  isFlashSale?: boolean;
  flashSalePrice?: number;
  flashSaleSlot?: string;
  /** Số suất giá flash sale còn lại (không có: không giới hạn). */
  flashSaleRemaining?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  /** Phân loại đã chọn (không có nếu sản phẩm không có phân loại). */
  selectedVariant?: string;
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
