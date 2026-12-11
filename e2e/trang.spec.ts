import { FRYER, expect, signIn, test } from './helpers';

test('tiêu đề riêng từng trang, thẻ SEO của sản phẩm, robots và sitemap', async ({ page, request }) => {
  for (const [path, title] of [['/', /NextShop/], ['/?cat=dientu', /Điện Tử/], ['/gio-hang', /Giỏ hàng/], ['/tro-giup/doi-tra', /Trả hàng/]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  }
  await page.goto(FRYER.path);
  await expect(page).toHaveTitle(/Philips/);
  const data = JSON.parse(await page.locator('script[type="application/ld+json"]').first().innerText());
  expect(data['@type']).toBe('Product');
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap:');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(FRYER.path);
  expect(sitemap).toContain('/gian-hang/');
});

test('link hỏng trả mã 404 thật', async ({ page }) => {
  for (const path of ['/san-pham/khong-co-dau', '/gian-hang/khong-co', '/tro-giup/khong-co', '/trang/khong-co']) {
    expect((await page.goto(path))?.status(), path).toBe(404);
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang này' })).toBeVisible();
  }
  expect((await page.goto(FRYER.path))?.status()).toBe(200);
});

test('ảnh hỏng được thay bằng biểu tượng', async ({ page }) => {
  await page.route(/images\.unsplash\.com/, route => route.abort());
  await page.goto('/');
  const card = page.getByRole('main').getByRole('img', { name: /Philips/ }).first();
  await expect(card).toBeVisible();
  // Biểu tượng thay thế là <span role="img">, không phải <img> hỏng.
  await expect.poll(() => card.evaluate(element => element.tagName)).toBe('SPAN');
});

test('mọi link trong chân trang đều mở được', async ({ page, request }) => {
  await page.goto('/');
  const hrefs = await page.locator('footer a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')!));
  expect(hrefs.length).toBeGreaterThan(5);
  for (const href of new Set(hrefs)) {
    if (href.startsWith('#')) await expect(page.locator(href)).toHaveCount(1);
    else expect((await request.get(href)).status(), href).toBe(200);
  }
});

test('chuyển trang danh sách', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: /trang/i }).getByRole('link', { name: /2/ }).first().click();
  await expect(page).toHaveURL(/page=2/);
});

test('bộ lọc sản phẩm: khoảng giá, chính hãng, kết hợp với sắp xếp và tìm kiếm', async ({ page }) => {
  // Lúc trang đang tải dần, React giữ một bản ẩn của danh sách.
  const listing = page.locator('section').filter({ has: page.getByRole('navigation', { name: 'Lọc theo ngành hàng' }) }).filter({ visible: true });
  const filters = page.getByRole('group', { name: 'Bộ lọc' });
  const cards = listing.getByRole('article');

  await page.goto('/?cat=dientu');
  const all = await cards.count();
  await filters.getByRole('link', { name: 'Trên 3 triệu' }).click();
  await expect(page).toHaveURL(/cat=dientu&min=3000000/);
  await expect(cards).toHaveCount(2);
  await expect(listing.getByText('2 sản phẩm', { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

  // Sắp xếp vẫn giữ bộ lọc.
  await page.getByRole('combobox', { name: /Sắp xếp/ }).selectOption({ label: 'Giá thấp đến cao' });
  await expect(page).toHaveURL(/min=3000000&sort=price_asc/);
  await expect(cards.first()).toContainText('Sony');

  // Tự nhập khoảng giá; nhập ngược thì đổi chỗ. Bấm lại vào bộ lọc đang chọn thì bỏ chọn.
  await filters.getByLabel('Giá từ').fill('900000');
  await filters.getByLabel('Giá đến').fill('500000');
  await filters.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(page).toHaveURL(/min=500000&max=900000/);
  await expect(filters.getByLabel('Giá từ')).toHaveValue('500.000');
  await expect(cards).toHaveCount(2);
  await filters.getByRole('link', { name: 'Còn hàng' }).click();
  await expect(page).toHaveURL(/stock=1/);
  await filters.getByRole('link', { name: 'Còn hàng' }).click();
  await expect(page).not.toHaveURL(/stock=1/);
  await filters.getByRole('link', { name: 'Xóa bộ lọc' }).click();
  await expect(page).toHaveURL(/cat=dientu&sort=price_asc$/);
  await expect(cards).toHaveCount(all);

  // Không có gì khớp: có lối thoát.
  await page.goto('/?cat=dientu&max=1000');
  await expect(listing.getByText('Không có sản phẩm nào khớp bộ lọc')).toBeVisible();
  await listing.getByRole('link', { name: 'Xóa bộ lọc' }).last().click();
  await expect(cards).toHaveCount(all);

  // Tìm kiếm kèm bộ lọc: search tìm, danh mục lọc.
  await page.goto('/?q=philips&max=1000000');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('BHD350');
  await page.goto('/?q=philips&mall=1&stock=1&min=1000000');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('HD9280');
});

test('trang gian hàng: mở từ sản phẩm, chỉ có hàng của shop; người bán sửa được phần giới thiệu', async ({ page }) => {
  await signIn(page, 'seller');
  const { shop } = await (await page.request.get('/api/v1/me/shop')).json();
  await page.goto('/kenh-nguoi-ban?tab=shop');
  const intro = `Đồ gia dụng chính hãng, bảo hành 12 tháng (${Date.now()}).`;
  await page.getByLabel('Giới thiệu gian hàng').fill(intro);
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin gian hàng.')).toBeVisible();

  await page.goto(FRYER.path);
  await page.getByRole('link', { name: 'Xem shop' }).click();
  await expect(page).toHaveURL(new RegExp(`/gian-hang/${shop.sellerId}$`));
  await expect(page.getByRole('heading', { level: 1, name: shop.shopName })).toBeVisible();
  await expect(page.getByText(intro)).toBeVisible();
  const { products, total } = await (await page.request.get(`/api/v1/catalog/products?sellerId=${shop.sellerId}&sort=price_asc&limit=20`)).json();
  const list = page.getByRole('region', { name: 'Sản phẩm của gian hàng' });
  await expect(list.getByRole('heading', { level: 2 })).toContainText(`(${total})`);
  await list.getByLabel('Sắp xếp').selectOption({ label: 'Giá thấp đến cao' });
  await expect(page).toHaveURL(/sort=price_asc/);
  await expect(list.getByRole('heading', { level: 3 })).toHaveText(products.map((product: { title: string }) => product.title));

  const profile = { description: shop.description, openTime: shop.openTime, closeTime: shop.closeTime };
  expect((await page.request.put('/api/v1/me/shop', { data: profile })).ok()).toBe(true);
});

test('kênh người bán và cổng quản trị chặn người không có quyền', async ({ page }) => {
  await page.goto('/quan-tri');
  // Khách chưa đăng nhập được đưa về trang chủ.
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await signIn(page, 'seller');
  await page.goto('/quan-tri');
  await expect(page.getByText(/quản trị viên/i).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Mục quản trị' })).toHaveCount(0);
});

for (const [account, base, tabs] of [
  ['seller', '/kenh-nguoi-ban', ['overview', 'products', 'add', 'orders', 'chats', 'reviews', 'marketing', 'shop']],
  ['admin', '/quan-tri', ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales', 'payments']],
  ['customer', '/tai-khoan', ['orders', 'chats', 'wishlist', 'addresses', 'profile']],
] as const) {
  test(`mọi mục của ${account} mở được, không tràn ngang trên điện thoại`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, account);
    for (const tab of tabs) {
      await page.goto(`${base}?tab=${tab}`);
      await expect(page.locator('main button, main input, main h2, main p, main table').filter({ visible: true }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${tab} tràn ngang`).toBeLessThanOrEqual(0);
    }
  });
}


test('địa chỉ: chọn tỉnh rồi phường/xã theo danh mục 34 tỉnh thành', async ({ page }) => {
  await signIn(page, 'customer');
  await page.goto('/tai-khoan?tab=addresses');
  await page.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const city = dialog.getByLabel(/Tỉnh \/ Thành phố/);
  const ward = dialog.getByLabel(/Phường \/ Xã/);
  await expect(dialog.getByText('Quận / Huyện')).toHaveCount(0);
  const options = (input: typeof city) => input.evaluate(element => [...(element as HTMLInputElement).list!.options].map(option => option.value));
  expect(await options(city)).toHaveLength(34);

  const receiver = `Người Nhận ${'ABCDEFGH'[Date.now() % 8]}`;
  await dialog.getByLabel(/Họ và tên người nhận/).fill(receiver);
  await dialog.getByLabel(/Số điện thoại/).fill('0988123456');
  await dialog.getByLabel(/Số nhà/).fill('Số 1 đường Thử Nghiệm');
  // Tỉnh đã sáp nhập không còn chọn được.
  await city.fill('Bình Dương');
  await ward.fill('Phường Bất Kỳ');
  await dialog.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Tỉnh/Thành phố');

  await city.fill('Đồng Nai');
  await expect(ward).toHaveValue('');
  await expect.poll(() => options(ward)).toContain('Phường Long Thành');
  await ward.fill('Phường Cầu Giấy');
  await dialog.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Đồng Nai');
  // Gõ tắt, không dấu: lưu đúng tên trong danh mục.
  await ward.fill('long thanh');
  await dialog.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(dialog).toBeHidden();
  const item = page.getByRole('listitem').filter({ hasText: receiver });
  await expect(item).toContainText('Số 1 đường Thử Nghiệm, Phường Long Thành, Đồng Nai');

  await item.getByRole('button', { name: /^Xóa địa chỉ/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(item).toHaveCount(0);
});

test('chat: khách hỏi shop từ trang sản phẩm, shop trả lời, hai bên thấy ngay', async ({ page, browser }) => {
  // Khách chưa đăng nhập thì được mời đăng nhập.
  await page.goto(FRYER.path);
  await page.getByRole('button', { name: 'Nhắn shop' }).click();
  await expect(page.getByRole('dialog', { name: 'Đăng nhập' })).toBeVisible();

  await signIn(page, 'customer');
  await page.goto(FRYER.path);
  await page.getByRole('button', { name: 'Nhắn shop' }).click();
  const popup = page.getByRole('region', { name: /^Trò chuyện với/ });
  await expect(popup.getByText(/^Hỏi về:/)).toContainText('Philips');
  const stamp = Date.now();
  const question = `Còn hàng không shop? (${stamp})`;
  await popup.getByLabel('Nội dung tin nhắn').fill(question);
  await popup.getByRole('button', { name: 'Gửi' }).click();
  const sent = popup.getByTestId('chat-message').filter({ hasText: question });
  await expect(sent).toBeVisible();
  // Sản phẩm đang xem đi kèm tin nhắn, chỉ kèm một lần.
  await expect(sent.getByRole('link')).toHaveAttribute('href', FRYER.path);
  await expect(popup.getByText(/^Hỏi về:/)).toHaveCount(0);

  const sellerContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const seller = await sellerContext.newPage();
  await signIn(seller, 'seller');
  await seller.goto('/kenh-nguoi-ban?tab=chats');
  await expect(seller.getByRole('button', { name: /^Tin nhắn \(\d+\)/ })).toBeVisible();
  await seller.getByRole('list', { name: 'Cuộc trò chuyện' }).getByRole('button', { name: new RegExp(`${stamp}`) }).click();
  const thread = seller.getByRole('region', { name: /^Trò chuyện với/ });
  await expect(thread.getByTestId('chat-message').filter({ hasText: question })).toBeVisible();
  // Shop đang xem thì tin thành đã đọc, người mua thấy "Đã xem".
  await expect(seller.getByRole('button', { name: 'Tin nhắn', exact: true })).toBeVisible();
  await expect(sent).toContainText('Đã xem');

  const answer = `Còn bạn nhé (${stamp})`;
  await thread.getByLabel('Nội dung tin nhắn').fill(answer);
  await thread.getByRole('button', { name: 'Gửi' }).click();
  // Không tải lại trang: tin đến qua luồng thời gian thực.
  await expect(popup.getByTestId('chat-message').filter({ hasText: answer })).toBeVisible();

  // Người mua đóng khung chat, shop nhắn tiếp: số chưa đọc hiện trên đầu trang và trong hộp tin nhắn.
  await popup.getByRole('button', { name: 'Đóng khung chat' }).click();
  await thread.getByLabel('Nội dung tin nhắn').fill(`Bạn lấy bản nào? (${stamp})`);
  await thread.getByRole('button', { name: 'Gửi' }).click();
  await page.getByRole('link', { name: /^Tin nhắn, \d+ chưa đọc$/ }).click();
  await page.getByRole('list', { name: 'Cuộc trò chuyện' }).getByRole('button', { name: new RegExp(`${stamp}`) }).click();
  await expect(page.getByTestId('chat-message').filter({ hasText: `Bạn lấy bản nào? (${stamp})` })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tin nhắn', exact: true })).toBeVisible();

  // Chủ shop không thấy nút nhắn ở gian hàng của mình.
  await seller.goto(FRYER.path);
  await expect(seller.getByRole('link', { name: 'Xem shop' })).toBeVisible();
  await expect(seller.getByRole('button', { name: 'Nhắn shop' })).toHaveCount(0);
  await sellerContext.close();
});
