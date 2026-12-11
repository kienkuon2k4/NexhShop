import { test as base, expect, type Page } from '@playwright/test';

/** Tài khoản demo do seed của service identity tạo. */
export const ACCOUNTS = {
  customer: 'customer@nextshop.vn',
  seller: 'seller@nextshop.vn',
  admin: 'admin@nextshop.vn',
} as const;
export const PASSWORD = '123456';

/** Nồi chiên có hai phân loại khác giá, do tài khoản `seller` bán. */
export const FRYER = {
  path: '/san-pham/noi-chien-khong-dau-philips-6-5l',
  variant: 'Bản Kèm Khay Nướng Pizza & Xiên Que',
};

/** `test` có kèm kiểm tra: trang không được có lỗi JavaScript. */
export const test = base.extend<{ noPageErrors: void }>({
  noPageErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await use();
    expect(errors, 'lỗi JavaScript trên trang').toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Đăng nhập qua API (nhanh); test riêng kiểm hộp đăng nhập. */
export async function signIn(page: Page, account: keyof typeof ACCOUNTS) {
  const response = await page.request.post('/api/v1/auth/login', { data: { email: ACCOUNTS[account], password: PASSWORD } });
  expect(response.ok(), `đăng nhập ${account}: ${response.status()}`).toBe(true);
  // Giỏ hàng lưu trong tài khoản: làm trống để test trước không ảnh hưởng.
  if (account === 'customer') {
    const cart = await page.request.get('/api/v1/me/cart');
    expect(cart.ok(), `đọc giỏ: ${cart.status()}`).toBe(true);
    const { lines } = await cart.json();
    if (!lines.length) return;
    const changes = lines.map((line: object) => ({ ...line, quantity: 0 }));
    const cleared = await page.request.patch('/api/v1/me/cart', { data: { changes } });
    expect(cleared.ok(), `làm trống giỏ: ${cleared.status()}`).toBe(true);
  }
}

/** Điền và gửi hộp đăng nhập đang mở. */
export async function fillLogin(page: Page, email: string, password = PASSWORD) {
  const dialog = page.getByRole('dialog', { name: 'Đăng nhập' });
  await dialog.getByLabel('Email').fill(email);
  await dialog.locator('input[autocomplete="current-password"]').fill(password);
  await dialog.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

/** Thêm nồi chiên (kèm phân loại) vào giỏ từ trang sản phẩm. */
export async function addFryer(page: Page) {
  await page.goto(FRYER.path);
  await page.getByRole('button', { name: FRYER.variant }).click();
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByRole('link', { name: 'Giỏ hàng, 1 sản phẩm' })).toBeVisible();
}

/** Từ giỏ hàng đi tới trang kết quả đặt hàng; trả về mã đơn. */
export async function checkout(page: Page, payment: 'COD' | 'VietQR' | 'thẻ') {
  await page.goto('/gio-hang?buoc=thanh-toan');
  const name = { COD: /nhận hàng/i, VietQR: /VietQR/i, thẻ: /giả lập/i }[payment];
  await page.getByRole('region', { name: 'Cách thanh toán' }).getByRole('radio', { name }).check();
  await page.getByRole('button', { name: 'Đặt hàng', exact: true }).click();
  await expect(page).toHaveURL(/\/dat-hang\//);
  await expect(page.getByTestId('placed-orders')).toBeVisible();
  return page.getByTestId('order-number').innerText();
}
