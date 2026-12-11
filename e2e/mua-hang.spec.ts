import type { Browser, Page } from '@playwright/test';
import { ACCOUNTS, FRYER, addFryer, checkout, expect, fillLogin, signIn, test } from './helpers';

/** Quản trị viên đánh dấu đã hoàn tiền cho đơn. */
async function refundAsAdmin(browser: Browser, orderNumber: string) {
  const adminContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await adminContext.newPage();
  await signIn(admin, 'admin');
  // Khoản hoàn tiền sang service payment qua hàng đợi sự kiện, chậm hơn một chút.
  await expect.poll(async () => (await admin.request.get('/api/v1/admin/payments/issues')).text()).toContain(orderNumber);
  await admin.goto('/quan-tri?tab=payments');
  await admin.getByRole('listitem').filter({ hasText: orderNumber }).getByRole('button', { name: 'Đã xử lý' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Đã xử lý' }).click();
  await expect(admin.getByRole('listitem').filter({ hasText: orderNumber })).toHaveCount(0);
  await adminContext.close();
}

const FRYER_TITLE = 'Nồi Chiên Không Dầu Điện Tử Philips';

test('khách: tìm hàng → chọn phân loại → giỏ → đăng nhập → đặt COD → hủy đơn', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Tìm kiếm sản phẩm' });
  await search.fill('noi chien philips');
  await search.press('Enter');
  await expect(page).toHaveURL(/\?q=/);
  await page.getByRole('main').getByRole('link', { name: /Nồi Chiên Không Dầu Điện Tử Philips/ }).first().click();
  await expect(page).toHaveURL(new RegExp(FRYER.path));

  // Chưa chọn phân loại thì chưa cho mua.
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByText(/Hãy chọn phân loại trước khi mua/)).toBeVisible();
  await page.getByRole('button', { name: FRYER.variant }).click();
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByRole('link', { name: 'Giỏ hàng, 1 sản phẩm' })).toBeVisible();

  // Giỏ của khách còn nguyên sau khi tải lại trang.
  await page.goto('/gio-hang');
  await page.reload();
  const line = page.getByTestId('cart-line');
  await expect(line).toHaveCount(1);
  await expect(line.getByRole('combobox')).toHaveValue(FRYER.variant);
  const total = await page.getByTestId('cart-total').innerText();

  await page.getByRole('button', { name: 'Đăng nhập để đặt hàng' }).click();
  await fillLogin(page, ACCOUNTS.customer, 'sai-mat-khau');
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await fillLogin(page, ACCOUNTS.customer);
  await expect(page.getByRole('dialog', { name: 'Đăng nhập' })).toBeHidden();
  await expect(page.getByTestId('cart-total')).toHaveText(total);

  const orderNumber = await checkout(page, 'COD');
  await expect(page.getByRole('heading', { name: 'Đặt hàng thành công' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Giỏ hàng, 0 sản phẩm' })).toBeVisible();

  await page.getByRole('link', { name: 'Xem đơn mua' }).click();
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await expect(card).toContainText(FRYER.variant);
  await card.getByRole('button', { name: 'Hủy đơn' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
  await expect(card).toContainText('Đã hủy');
});

test('thanh toán VietQR: hiện mã QR, tiền về thì đơn tự cập nhật', async ({ page }) => {
  await signIn(page, 'customer');
  await addFryer(page);
  await checkout(page, 'VietQR');
  await expect(page.getByRole('heading', { name: 'Đã đặt hàng, chờ thanh toán' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Mã QR chuyển khoản VietQR' })).toBeVisible();
  await page.getByRole('button', { name: /giả lập/i }).click();
  await expect(page.getByText('✓ Đã thanh toán')).toBeVisible();
});

test('thẻ giả lập: thanh toán, hủy đơn, hệ thống tự hoàn tiền', async ({ page }) => {
  await signIn(page, 'customer');
  await addFryer(page);
  const orderNumber = await checkout(page, 'thẻ');
  await page.getByRole('button', { name: 'Thanh toán bằng thẻ (giả lập)' }).click();
  await expect(page.getByText('✓ Đã thanh toán')).toBeVisible();

  await page.goto('/tai-khoan');
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await card.getByRole('button', { name: 'Hủy đơn' }).click();
  await expect(page.getByRole('dialog')).toContainText('sẽ hoàn');
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
  await expect(card).toContainText(/Chờ hoàn|Đã hoàn/);
  await expect.poll(async () => { await page.reload(); await card.waitFor(); return card.innerText(); }).toContain('Đã hoàn');
});

test('giỏ hàng và yêu thích theo tài khoản sang trình duyệt khác', async ({ page, browser }) => {
  await signIn(page, 'customer');
  await addFryer(page);
  const heart = page.getByRole('button', { name: /vào yêu thích|khỏi yêu thích/ }).first();
  if (await heart.getAttribute('aria-pressed') === 'false') await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  // Giỏ đồng bộ lên tài khoản sau một nhịp ngắn.
  await expect.poll(async () => (await (await page.request.get('/api/v1/me/cart')).text()).includes('shopee-philips-hd9280')).toBe(true);

  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const otherPage = await other.newPage();
  await otherPage.request.post('/api/v1/auth/login', { data: { email: ACCOUNTS.customer, password: '123456' } });
  await otherPage.goto('/gio-hang');
  await expect(otherPage.getByTestId('cart-line')).toHaveCount(1);
  await otherPage.goto('/tai-khoan?tab=wishlist');
  await expect(otherPage.getByRole('main').getByText(/Nồi Chiên Không Dầu Điện Tử Philips/).first()).toBeVisible();
  await other.close();
});

/** Mua COD, shop giao hàng, người mua trả hàng và shop duyệt: đơn đang chờ hoàn tiền. */
async function returnCodOrder(page: Page, browser: Browser) {
  await signIn(page, 'customer');
  await page.request.delete('/api/v1/payments/refund-account');
  await addFryer(page);
  const orderNumber = await checkout(page, 'COD');

  const sellerContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const seller = await sellerContext.newPage();
  await signIn(seller, 'seller');
  await seller.goto('/kenh-nguoi-ban?tab=orders');
  const row = seller.getByTestId('seller-order').filter({ hasText: orderNumber });
  for (const step of ['Xác nhận & đóng gói', 'Bàn giao vận chuyển', 'Khách đã nhận hàng']) await row.getByRole('button', { name: step }).click();
  await expect(row).toContainText('Đã giao');

  await page.goto('/tai-khoan');
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await card.getByRole('button', { name: /Trả hàng/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('textarea').fill('Sản phẩm không đúng mô tả.');
  await dialog.getByRole('button', { name: /Gửi yêu cầu/ }).click();
  await expect(card).toContainText('Chờ shop duyệt trả hàng');

  await seller.reload();
  await seller.getByRole('article').filter({ hasText: orderNumber }).getByRole('button', { name: 'Duyệt trả hàng' }).click();
  await sellerContext.close();
  await expect.poll(async () => { await page.reload(); await card.waitFor(); return card.innerText(); }).toContain('Chờ hoàn');
  return { card, orderNumber };
}

test('trả hàng COD: người mua thêm tài khoản ngân hàng, hệ thống tự hoàn tiền', async ({ page, browser }) => {
  const { card, orderNumber } = await returnCodOrder(page, browser);
  // Khoản hoàn sang service payment qua hàng đợi sự kiện, chậm hơn trạng thái đơn một chút.
  await expect.poll(async () => (await page.request.get('/api/v1/payments/refund-account')).text()).toContain(orderNumber);
  await page.reload();
  await page.getByRole('status').filter({ hasText: orderNumber }).getByRole('link', { name: 'Thêm tài khoản' }).click();
  const form = page.getByRole('region', { name: 'Tài khoản nhận tiền hoàn' });
  await form.getByLabel('Ngân hàng').selectOption({ label: 'Vietcombank' });
  await form.getByLabel('Số tài khoản').fill('0123 456 789');
  await form.getByLabel('Chủ tài khoản').fill('Nguyễn Văn Khách');
  await form.getByRole('button', { name: 'Lưu tài khoản' }).click();
  await expect(form).toContainText('Vietcombank •••• 6789');
  await page.goto('/tai-khoan');
  await expect.poll(async () => { await page.reload(); await card.waitFor(); return card.innerText(); }).toContain('Đã hoàn');
  await page.request.delete('/api/v1/payments/refund-account');
});

test('trả hàng COD: người mua không có tài khoản, quản trị viên hoàn tay', async ({ page, browser }) => {
  const { card, orderNumber } = await returnCodOrder(page, browser);
  await refundAsAdmin(browser, orderNumber);
  await expect.poll(async () => { await page.reload(); await card.waitFor(); return card.innerText(); }).toContain('Đã hoàn');
});

test('người bán đặt tồn kho từng phân loại: phân loại hết hàng thì không chọn mua được', async ({ page, browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const seller = await context.newPage();
  await signIn(seller, 'seller');
  /** Đổi tồn kho phân loại đầu tiên của nồi chiên, trả về số cũ. */
  const setStock = async (value: string) => {
    await seller.goto('/kenh-nguoi-ban?tab=products');
    await seller.getByRole('row').filter({ hasText: FRYER_TITLE }).getByRole('button', { name: 'Sửa', exact: true }).click();
    const form = seller.getByRole('dialog');
    const input = form.getByLabel('Tồn kho phân loại 1');
    const before = await input.inputValue();
    await input.fill(value);
    await form.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect(form).toBeHidden();
    return before;
  };

  const before = await setStock('0');
  try {
    await expect(seller.getByTestId('low-stock-panel')).toContainText('Bản Tiêu Chuẩn 6.5L');
    await page.goto(FRYER.path);
    await expect(page.getByRole('button', { name: /Bản Tiêu Chuẩn 6\.5L.*hết hàng/ })).toBeDisabled();
    await page.getByRole('button', { name: FRYER.variant }).click();
    await expect(page.getByRole('button', { name: 'Thêm vào giỏ hàng' })).toBeEnabled();
  } finally {
    await setStock(before);
    await context.close();
  }
  await page.reload();
  await expect(page.getByRole('button', { name: /Bản Tiêu Chuẩn 6\.5L/ })).toBeEnabled();
});

test('đặt hàng xong: email tới người mua và shop, nút trong email mở đúng đơn', async ({ page, request }) => {
  const mailbox = process.env.E2E_MAIL_URL;
  test.skip(!mailbox, 'Cần E2E_MAIL_URL (hộp thư thử Mailpit của stack).');
  await signIn(page, 'customer');
  await addFryer(page);
  const orderNumber = await checkout(page, 'COD');

  type Found = { messages: { ID: string; Subject: string; To: { Address: string }[] }[] };
  const find = async () => (await (await request.get(`${mailbox}/api/v1/search`, { params: { query: `subject:"${orderNumber}"` } })).json() as Found).messages;
  await expect.poll(async () => (await find()).map(mail => `${mail.To[0].Address}: ${mail.Subject}`).sort(), { timeout: 30_000 }).toEqual([
    `${ACCOUNTS.customer}: Đặt hàng thành công #${orderNumber}`,
    `${ACCOUNTS.seller}: Đơn mới #${orderNumber}`,
  ]);

  const mail = (await find()).find(item => item.To[0].Address === ACCOUNTS.customer)!;
  const { HTML } = await (await request.get(`${mailbox}/api/v1/message/${mail.ID}`)).json() as { HTML: string };
  expect(HTML).toContain('2.150.000₫');
  const link = new URL(/href="([^"]+)"/.exec(HTML)![1].replaceAll('&amp;', '&'));
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId('order-card')).toHaveCount(1);
  await expect(page.getByTestId('order-card')).toContainText(orderNumber);
});
