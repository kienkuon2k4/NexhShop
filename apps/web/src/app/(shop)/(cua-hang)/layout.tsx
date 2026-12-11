import { StoreFrame } from '@/components/marketplace/StoreFrame';

// Các trang mua sắm dùng chung header và footer; chuyển trang chỉ thay phần nội dung ở giữa.
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return <StoreFrame>{children}</StoreFrame>;
}
