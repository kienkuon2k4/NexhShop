import { defineConfig, devices } from '@playwright/test';

// Test E2E bằng trình duyệt thật, chạy với một stack đã bật sẵn và đã nạp dữ liệu demo (npm run db:seed).
// Test có đặt đơn thật: đừng trỏ vào hệ thống có dữ liệu cần giữ. Đổi địa chỉ bằng biến E2E_BASE_URL.
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // Các test dùng chung tài khoản demo và kho hàng nên chạy lần lượt.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    locale: 'vi-VN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
