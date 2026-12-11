import type { BuyerOrder, OrderStatus, ShippingAddress } from '@/types';

// Nhãn và màu hiển thị của đơn hàng, dùng chung cho người mua và người bán.

export const ORDER_STATUS: Record<OrderStatus, { label: string; className: string }> = {
  AWAITING_PAYMENT: { label: '💳 Chờ thanh toán', className: 'bg-amber-100 text-amber-900' },
  PENDING: { label: '⏳ Chờ shop xác nhận', className: 'bg-amber-100 text-amber-900' },
  PACKING: { label: '📦 Shop đang đóng hàng', className: 'bg-indigo-100 text-indigo-800' },
  SHIPPED: { label: '🚚 Đang giao hàng', className: 'bg-sky-100 text-sky-800' },
  DELIVERED: { label: '✓ Đã giao hàng', className: 'bg-emerald-100 text-emerald-800' },
  CANCELLED: { label: '✕ Đã hủy', className: 'bg-slate-200 text-slate-600' },
};

export const PAYMENT_LABEL: Record<BuyerOrder['paymentMethod'], string> = {
  COD: 'Thanh toán khi nhận hàng (COD)',
  VIETQR: 'Chuyển khoản VietQR',
  CARD: 'Thẻ ATM / Visa / Mastercard',
};

export const ADDRESS_LABEL: Record<ShippingAddress['label'], string> = {
  'NHÀ RIÊNG': '🏠 Nhà riêng',
  'CƠ QUAN': '🏢 Cơ quan',
  'KHÁC': '📍 Khác',
};

export const formatAddress = (address: Pick<ShippingAddress, 'addressLine' | 'ward' | 'district' | 'city'>) =>
  [address.addressLine, address.ward, address.district, address.city].filter(Boolean).join(', ');

/** Giờ:phút của hạn thanh toán. */
export const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
