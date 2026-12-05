import test from 'node:test';
import assert from 'node:assert/strict';

// Mô phỏng công thức tính toán tài chính sàn NextShop
function calculateShopFinancials({
  shopName,
  shopGMV,
  orderCount,
  itemsSold,
  commissionRate,
  boostFee = 50000,
  flashSaleFee = 100000,
  isMall = true
}) {
  const mallFee = isMall ? 200000 : 0;
  const totalAdvertisingFee = boostFee + flashSaleFee + mallFee;
  const commissionFee = Math.round(shopGMV * (commissionRate / 100));
  const netPayout = Math.max(0, shopGMV - commissionFee - totalAdvertisingFee);

  let settlementStatus = 'CHUA_CO_DON';
  if (shopGMV > 0) {
    settlementStatus = 'DA_QUYET_TOAN';
  }

  return {
    shopName,
    gmv: shopGMV,
    orderCount,
    itemsSold,
    commissionRate,
    commissionFee,
    boostFee,
    flashSaleFee,
    mallFee,
    advertisingFee: totalAdvertisingFee,
    netPayout,
    settlementStatus
  };
}

function calculatePlatformTotals(shopsList) {
  const totalGMV = shopsList.reduce((sum, s) => sum + s.gmv, 0);
  const totalCommission = shopsList.reduce((sum, s) => sum + s.commissionFee, 0);
  const totalAdvertising = shopsList.reduce((sum, s) => sum + s.advertisingFee, 0);
  const totalPlatformNetRevenue = totalCommission + totalAdvertising;
  const totalSellerPayout = shopsList.reduce((sum, s) => sum + s.netPayout, 0);
  const totalOrders = shopsList.reduce((sum, s) => sum + s.orderCount, 0);
  const totalItemsSold = shopsList.reduce((sum, s) => sum + s.itemsSold, 0);
  const takeRate = totalGMV > 0 ? ((totalPlatformNetRevenue / totalGMV) * 100).toFixed(1) : '0.0';

  return {
    totalGMV,
    totalCommission,
    totalAdvertising,
    totalPlatformNetRevenue,
    totalSellerPayout,
    totalOrders,
    totalItemsSold,
    takeRate
  };
}

test('Admin Financial: Tính toán hoa hồng sàn 8.0% chuẩn xác', () => {
  const shop = calculateShopFinancials({
    shopName: 'Gia Dụng Thông Minh Việt',
    shopGMV: 1890000,
    orderCount: 1,
    itemsSold: 1,
    commissionRate: 8.0,
    boostFee: 50000,
    flashSaleFee: 100000,
    isMall: true
  });

  assert.equal(shop.gmv, 1890000);
  assert.equal(shop.commissionFee, 151200); // 1.890.000 * 8% = 151.200
  assert.equal(shop.advertisingFee, 350000); // 50k boost + 100k flash + 200k mall
  assert.equal(shop.netPayout, 1388800); // 1.890.000 - 151.200 - 350.000 = 1.388.800
});

test('Admin Financial: Điều chỉnh linh hoạt % phí sàn (3%, 5%, 10%, 12%)', () => {
  const gmv = 10000000; // 10 triệu
  [3, 5, 8, 10, 12].forEach(rate => {
    const shop = calculateShopFinancials({
      shopName: 'Test Shop',
      shopGMV: gmv,
      orderCount: 5,
      itemsSold: 10,
      commissionRate: rate,
      boostFee: 0,
      flashSaleFee: 0,
      isMall: false
    });

    const expectedFee = gmv * (rate / 100);
    assert.equal(shop.commissionFee, expectedFee);
    assert.equal(shop.netPayout, gmv - expectedFee);
  });
});

test('Admin Financial: Tổng hợp doanh thu toàn sàn và tỷ suất Take-Rate', () => {
  const shops = [
    calculateShopFinancials({
      shopName: 'Gia Dụng Thông Minh Việt',
      shopGMV: 4500000,
      orderCount: 2,
      itemsSold: 3,
      commissionRate: 8.0,
      boostFee: 50000,
      flashSaleFee: 100000,
      isMall: true
    }),
    calculateShopFinancials({
      shopName: 'NextStreet Fashion Official',
      shopGMV: 2000000,
      orderCount: 1,
      itemsSold: 2,
      commissionRate: 8.0,
      boostFee: 50000,
      flashSaleFee: 100000,
      isMall: true
    }),
    calculateShopFinancials({
      shopName: 'TechZone Phụ Kiện & Điện Tử',
      shopGMV: 0,
      orderCount: 0,
      itemsSold: 0,
      commissionRate: 8.0,
      boostFee: 50000,
      flashSaleFee: 100000,
      isMall: true
    })
  ];

  const totals = calculatePlatformTotals(shops);

  assert.equal(totals.totalGMV, 6500000);
  assert.equal(totals.totalOrders, 3);
  assert.equal(totals.totalItemsSold, 5);
  // Hoa hồng: (4.5M + 2.0M) * 8% = 520.000
  assert.equal(totals.totalCommission, 520000);
  // Phí quảng cáo: 3 shop * 350.000 = 1.050.000
  assert.equal(totals.totalAdvertising, 1050000);
  // Doanh thu sàn thực nhận = 520.000 + 1.050.000 = 1.570.000
  assert.equal(totals.totalPlatformNetRevenue, 1570000);
  // Take-rate = (1.570.000 / 6.500.000) * 100 = 24.2%
  assert.equal(totals.takeRate, '24.2');
});

test('Admin Financial: Thực nhận của shop không bao giờ bị âm', () => {
  const shop = calculateShopFinancials({
    shopName: 'Shop Mới Chưa Có Doanh Thu',
    shopGMV: 100000,
    orderCount: 1,
    itemsSold: 1,
    commissionRate: 10.0,
    boostFee: 100000,
    flashSaleFee: 200000,
    isMall: true
  });

  // GMV: 100k, Commission: 10k, Ad: 500k -> 100k - 10k - 500k = -410k -> clamped to 0
  assert.equal(shop.netPayout, 0);
});
