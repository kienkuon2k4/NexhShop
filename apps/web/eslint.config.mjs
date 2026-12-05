import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Nợ kỹ thuật có từ trước Giai đoạn 0. Các file này được viết lại ở Giai đoạn 1
  // (chuyển state từ localStorage lên API, tách page.tsx thành route), nên tạm hạ xuống warning.
  // Không thêm file mới vào danh sách này; xóa file khỏi đây khi đã sửa xong.
  {
    files: [
      "src/app/page.tsx",
      "src/app/api/chat/route.ts",
      "src/components/admin/AdminDashboard.tsx",
      "src/components/auth/BecomeSellerModal.tsx",
      "src/components/auth/LoginModal.tsx",
      "src/components/buyer/BuyerDashboard.tsx",
      "src/components/home/ProductGrid.tsx",
      "src/components/layout/Header.tsx",
      "src/components/pdp/ProductDetailView.tsx",
      "src/components/seller/SellerDashboard.tsx",
      "src/context/AuthContext.tsx",
      "src/context/ChatContext.tsx",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
