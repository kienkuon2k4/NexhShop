import { MarketplaceProvider } from '@/components/marketplace/MarketplaceContext';

// Các trang mua sắm, kênh người bán và cổng quản trị dùng chung giỏ hàng, danh sách yêu thích và các modal.
// Layout giữ nguyên khi chuyển trang nên giỏ hàng và modal không bị mất.
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <MarketplaceProvider>{children}</MarketplaceProvider>;
}
