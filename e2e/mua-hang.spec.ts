import type { Browser, Locator, Page } from '@playwright/test';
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

test('xóa hết sản phẩm trong giỏ: hiện giỏ trống, không xoay mãi', async ({ page }) => {
  await addFryer(page);
  await page.goto('/gio-hang');
  await page.getByTestId('cart-line').getByRole('button', { name: 'Xóa' }).click();
  await expect(page.getByRole('heading', { name: 'Giỏ hàng của bạn đang trống' })).toBeVisible();
  await expect(page.getByText('Đang tải giỏ hàng')).toHaveCount(0);

  // Thêm lại thì giỏ hoạt động bình thường.
  await addFryer(page);
  await page.goto('/gio-hang');
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
});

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

/** Người mua đặt COD một nồi chiên; trả về trang của shop đang mở danh sách đơn và dòng của đơn đó. */
async function sellerWithCodOrder(page: Page, browser: Browser) {
  await signIn(page, 'customer');
  await addFryer(page);
  const orderNumber = await checkout(page, 'COD');
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const seller = await context.newPage();
  await signIn(seller, 'seller');
  await seller.goto('/kenh-nguoi-ban?tab=orders');
  const row = seller.getByTestId('seller-order').filter({ hasText: orderNumber });
  return { context, seller, row, orderNumber };
}

/** Shop đóng gói rồi bàn giao cho đơn vị vận chuyển. */
async function ship(seller: Page, row: Locator, carrier: string, trackingCode?: string) {
  await row.getByRole('button', { name: 'Xác nhận & đóng gói' }).click();
  await row.getByRole('button', { name: 'Bàn giao vận chuyển' }).click();
  const dialog = seller.getByRole('dialog', { name: /Bàn giao vận chuyển/ });
  await dialog.getByLabel('Đơn vị vận chuyển').selectOption({ label: carrier });
  if (trackingCode) await dialog.getByLabel('Mã vận đơn').fill(trackingCode);
  await dialog.getByRole('button', { name: 'Bàn giao', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Đang giao');
}

/** Mua COD, shop giao hàng, người mua trả hàng và shop duyệt: đơn đang chờ hoàn tiền. */
async function returnCodOrder(page: Page, browser: Browser) {
  const { context: sellerContext, seller, row, orderNumber } = await sellerWithCodOrder(page, browser);
  await page.request.delete('/api/v1/payments/refund-account');
  await ship(seller, row, 'Shop tự giao');
  await row.getByRole('button', { name: 'Khách đã nhận hàng' }).click();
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

test('vận đơn: shop nhập mã và cập nhật hành trình, người mua tra cứu rồi xác nhận đã nhận hàng', async ({ page, browser }) => {
  const { context, seller, row, orderNumber } = await sellerWithCodOrder(page, browser);
  const code = `E2E${Date.now()}`;
  await ship(seller, row, 'Giao Hàng Nhanh (GHN)', code.toLowerCase());
  await expect(row).toContainText(code);
  await row.getByRole('button', { name: 'Cập nhật hành trình' }).click();
  const dialog = seller.getByRole('dialog', { name: /Hành trình giao hàng/ });
  await dialog.getByLabel('Đang vận chuyển').check();
  await dialog.getByLabel('Ghi chú cho người mua').fill('Kho Cầu Giấy');
  await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(dialog).toBeHidden();
  await context.close();

  await page.goto('/tai-khoan');
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await expect(card.getByTestId('shipment')).toContainText(code);
  await expect(card.getByTestId('shipment')).toContainText('Đang vận chuyển');
  await expect(card.getByRole('link', { name: 'Tra cứu' })).toHaveAttribute('href', `https://donhang.ghn.vn/?order_code=${code}`);
  await card.getByRole('button', { name: 'Chi tiết' }).click();
  await expect(page.getByTestId('order-timeline')).toContainText('Kho Cầu Giấy');
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await card.getByRole('button', { name: 'Đã nhận được hàng' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đã nhận được hàng' }).click();
  await expect(card).toContainText('✓ Đã giao hàng');
  await expect(card.getByRole('button', { name: /Trả hàng/ })).toBeVisible();
});

test('vận đơn: giao không thành công, hàng về shop thì đơn hủy và tồn kho trở lại như cũ', async ({ page, browser }) => {
  const stock = async () => {
    const { products } = await (await page.request.get('/api/v1/catalog/products?ids=shopee-philips-hd9280')).json() as { products: { stockQuantity: number }[] };
    return products[0].stockQuantity;
  };
  const before = await stock();
  const { context, seller, row, orderNumber } = await sellerWithCodOrder(page, browser);
  await ship(seller, row, 'Shop tự giao');
  await expect.poll(stock).toBe(before - 1);
  await row.getByRole('button', { name: 'Cập nhật hành trình' }).click();
  const dialog = seller.getByRole('dialog', { name: /Hành trình giao hàng/ });
  await expect(dialog.getByRole('button', { name: 'Hàng đã về shop' })).toBeHidden();
  await dialog.getByLabel('Giao không thành công').check();
  await dialog.getByLabel('Ghi chú cho người mua').fill('Không gọi được người nhận');
  await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(row).toContainText('Giao không thành công');
  await row.getByRole('button', { name: 'Cập nhật hành trình' }).click();
  await dialog.getByRole('button', { name: 'Hàng đã về shop' }).click();
  await seller.getByRole('button', { name: 'Hàng đã về, hủy đơn' }).click();
  await expect(row).toContainText('Đã hủy');
  await expect.poll(stock).toBe(before);
  await context.close();
  await page.goto('/tai-khoan');
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await expect(card).toContainText('Đã hủy');
  await card.getByRole('button', { name: 'Chi tiết' }).click();
  await expect(page.getByTestId('order-timeline')).toContainText('Không gọi được người nhận');
});

test('NextShip giả lập: hành trình tự chạy đến khi giao xong', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { context, seller, row, orderNumber } = await sellerWithCodOrder(page, browser);
  await ship(seller, row, 'NextShip (giả lập)');
  await expect(row.getByTestId('shipment')).toContainText(/NS\d+/);
  await expect(row).toContainText('✓ Đã giao hàng', { timeout: 90_000 });
  await context.close();
  await page.goto('/tai-khoan');
  const card = page.getByTestId('order-card').filter({ hasText: orderNumber });
  await card.getByRole('button', { name: 'Chi tiết' }).click();
  for (const text of ['Đã đến kho trung chuyển', 'Đang giao tới người nhận', 'Giao hàng thành công']) {
    await expect(page.getByTestId('order-timeline')).toContainText(text);
  }
});

test('đánh giá kèm ảnh, shop trả lời, khách xem trên trang sản phẩm', async ({ page, browser }) => {
  // Ảnh PNG 1x1.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const comment = 'Mình rất thích, nồi chiên giòn và dễ rửa.';
  await signIn(page, 'customer');
  // Mỗi người chỉ đánh giá một lần: chạy lại trên cùng dữ liệu thì dùng đánh giá đã có.
  const { reviews } = await (await page.request.get('/api/v1/catalog/products/shopee-philips-hd9280/reviews')).json() as { reviews: { comment: string }[] };
  if (!reviews.some(review => review.comment === comment)) {
    await page.goto('/tai-khoan');
    const card = page.getByTestId('order-card').filter({ hasText: '✓ Đã giao hàng' }).filter({ hasText: FRYER_TITLE }).first();
    await card.getByRole('button', { name: 'Đánh giá' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: '4 sao' }).click();
    await dialog.getByLabel('Nội dung đánh giá').fill(comment);
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'anh.png', mimeType: 'image/png', buffer: png });
    await expect(dialog.getByRole('img', { name: 'Ảnh đánh giá 1' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Gửi đánh giá' }).click();
    await expect(page.getByText('Đã đăng đánh giá')).toBeVisible();
  }
  // Đã đánh giá thì đơn hàng không mời đánh giá nữa.
  await page.goto('/tai-khoan');
  const reviewed = page.getByTestId('order-card').filter({ hasText: '✓ Đã giao hàng' }).filter({ hasText: FRYER_TITLE }).first();
  await expect(reviewed.getByText('Đã đánh giá')).toBeVisible();
  await expect(reviewed.getByRole('button', { name: 'Đánh giá' })).toHaveCount(0);

  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const seller = await context.newPage();
  await signIn(seller, 'seller');
  await seller.goto('/kenh-nguoi-ban?tab=reviews');
  const row = seller.getByTestId('seller-review').filter({ hasText: comment });
  await row.getByRole('button', { name: /^(Trả lời|Sửa trả lời)$/ }).click();
  const answer = `Cảm ơn bạn đã ủng hộ shop (${Date.now()}).`;
  await row.getByRole('textbox').fill(answer);
  await row.getByRole('button', { name: 'Đăng trả lời' }).click();
  await expect(row.getByTestId('shop-reply')).toContainText(answer);
  await context.close();

  await page.goto(FRYER.path);
  const review = page.getByRole('listitem').filter({ hasText: comment });
  await expect(review.getByTestId('shop-reply')).toContainText(answer);
  await page.getByRole('button', { name: /^Có ảnh \(/ }).click();
  await review.getByRole('button', { name: /Xem ảnh 1/ }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: /^Ảnh 1 của/ })).toBeVisible();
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
