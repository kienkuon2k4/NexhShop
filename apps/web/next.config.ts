import path from "node:path";
import type { NextConfig } from "next";

// Hostname (không kèm cổng) được phép gọi dev server ngoài localhost, ví dụ IP LAN khi thử trên điện thoại.
// Đặt trong .env.local: NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins,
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
