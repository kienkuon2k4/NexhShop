import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NotificationHost } from "@/components/ui/NotificationHost";
import { AuthProvider } from "@/context/AuthContext";
import { ChatProvider } from "@/context/ChatContext";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  // Gốc của các đường dẫn tương đối trong metadata (canonical, ảnh chia sẻ).
  metadataBase: new URL(process.env.WEB_URL || "http://localhost:3000"),
  title: { default: "NextShop - Đại Siêu Thị Trực Tuyến Đa Ngành Hàng", template: "%s | NextShop" },
  description: "Mua sắm thiết bị gia dụng, thời trang, phụ kiện và đồ điện tử từ nhiều gian hàng: thanh toán khi nhận hàng, VietQR hoặc thẻ, giao hỏa tốc hoặc tiêu chuẩn.",
  openGraph: { siteName: "NextShop", locale: "vi_VN", type: "website" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900 overflow-x-hidden w-full">
        <AuthProvider>
          <ChatProvider>
            {children}
          </ChatProvider>
        </AuthProvider>
        <NotificationHost />
      </body>
    </html>
  );
}
