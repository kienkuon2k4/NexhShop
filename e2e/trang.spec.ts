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
  ['seller', '/kenh-nguoi-ban', ['overview', 'products', 'add', 'orders', 'reviews', 'marketing', 'shop']],
  ['admin', '/quan-tri', ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales', 'payments']],
  ['customer', '/tai-khoan', ['orders', 'wishlist', 'addresses', 'profile']],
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

