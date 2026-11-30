import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_PRODUCTS } from '../src/data/mockData.ts';
import { INITIAL_USERS } from '../src/data/demo-accounts.ts';

test('5. Kiểm thử Phân chia và Cách ly Sản phẩm theo từng Shop (Shop Isolation)', async (t) => {
  await t.test('Mỗi sản phẩm trên sàn đều có sellerId và shopName định danh rõ ràng', () => {
    assert.equal(MOCK_PRODUCTS.length, 40, 'Hệ thống khởi tạo có 40 sản phẩm chuẩn');
    for (const prod of MOCK_PRODUCTS) {
      assert.ok(prod.sellerId, `Sản phẩm ${prod.id} phải có sellerId`);
      assert.ok(prod.shopName, `Sản phẩm ${prod.id} phải có shopName`);
    }
  });

  await t.test('Shop Gia Dụng Việt (usr-seller-01) chỉ quản lý sản phẩm Gia Dụng', () => {
    const giadungProducts = MOCK_PRODUCTS.filter(p => p.sellerId === 'usr-seller-01');
    assert.equal(giadungProducts.length, 10);
    assert.ok(giadungProducts.every(p => p.category === 'giadung'));
    assert.ok(giadungProducts.every(p => p.shopName === 'Gia Dụng Thông Minh Việt'));
  });

  await t.test('Shop Thời Trang (usr-seller-02) chỉ quản lý sản phẩm Thời Trang & Sneaker', () => {
    const fashionProducts = MOCK_PRODUCTS.filter(p => p.sellerId === 'usr-seller-02');
    assert.equal(fashionProducts.length, 10);
    assert.ok(fashionProducts.every(p => p.category === 'thoitrang'));
    assert.ok(fashionProducts.every(p => p.shopName === 'NextStreet Fashion Official'));
  });

  await t.test('Shop Điện Tử (usr-seller-03) chỉ quản lý sản phẩm Điện Tử', () => {
    const techProducts = MOCK_PRODUCTS.filter(p => p.sellerId === 'usr-seller-03');
    assert.equal(techProducts.length, 10);
    assert.ok(techProducts.every(p => p.category === 'dientu'));
  });

  await t.test('Shop Balo & Tiện Ích (usr-seller-04) chỉ quản lý sản phẩm Phụ Kiện & Balo', () => {
    const travelProducts = MOCK_PRODUCTS.filter(p => p.sellerId === 'usr-seller-04');
    assert.equal(travelProducts.length, 10);
    assert.ok(travelProducts.every(p => p.category === 'phukien'));
  });

  await t.test('Shop mới tạo hoàn toàn không bị dùng chung hoặc thấy sản phẩm của shop khác', () => {
    const newSellerId = 'usr-new-seller-999';
    const newShopProducts = MOCK_PRODUCTS.filter(p => p.sellerId === newSellerId);
    assert.equal(newShopProducts.length, 0, 'Shop mới khởi tạo kho hàng phải độc lập, không bị lẫn sản phẩm shop khác');
  });

  await t.test('Tài khoản demo người bán được định cấu hình đầy đủ thông tin gian hàng', () => {
    assert.ok(INITIAL_USERS['seller@nextshop.vn'].shopInfo);
    assert.ok(INITIAL_USERS['fashion@nextshop.vn'].shopInfo);
    assert.ok(INITIAL_USERS['tech@nextshop.vn'].shopInfo);
    assert.ok(INITIAL_USERS['travel@nextshop.vn'].shopInfo);
  });
});
