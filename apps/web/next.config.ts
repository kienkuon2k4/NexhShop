import path from "node:path";
import type { NextConfig } from "next";

// Hostname (không kèm cổng) được phép gọi dev server ngoài localhost, ví dụ IP LAN khi thử trên điện thoại.
// Đặt trong .env.local: NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Địa chỉ API Gateway mà server Next.js chuyển tiếp /api/v1/* tới. Đọc lúc build (rewrites được ghi vào bản build).
// Gateway định tuyến tiếp tới identity/core; CORE_API_URL là tên cũ, vẫn nhận để không gãy .env cũ.
const apiGatewayUrl = (process.env.API_GATEWAY_URL ?? process.env.CORE_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  allowedDevOrigins,
  // Trình duyệt gọi /api/v1/* cùng origin với web, nên cookie phiên httpOnly dùng được mà không cần CORS.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiGatewayUrl}/:path*` }];
  },
  // Link cũ dạng /?view=... (trước khi tách route) chuyển sang trang tương ứng; query cũ được giữ nguyên kèm theo.
  async redirects() {
    const view = (value: string) => ({ type: "query" as const, key: "view", value });
    return [
      { source: "/", has: [view("pdp"), { type: "query", key: "slug", value: "(?<slug>.+)" }], destination: "/san-pham/:slug", permanent: false },
      { source: "/", has: [view("cart")], destination: "/gio-hang", permanent: false },
      { source: "/", has: [view("buyer")], destination: "/tai-khoan", permanent: false },
      { source: "/", has: [view("seller")], destination: "/kenh-nguoi-ban", permanent: false },
      { source: "/", has: [view("admin")], destination: "/quan-tri", permanent: false },
    ];
  },
  // Ảnh sản phẩm lấy thẳng từ nơi lưu ảnh theo đúng cỡ cần hiển thị (xem src/lib/image-loader.ts).
  images: { loader: "custom", loaderFile: "./src/lib/image-loader.ts" },
  // Build ra .next/standalone để đóng gói Docker. Trong monorepo phải trỏ tracing về thư mục gốc repo.
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
