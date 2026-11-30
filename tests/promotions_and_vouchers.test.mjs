import test from 'node:test';
import assert from 'node:assert/strict';

// Helper tính toán Flash Sale
function calculateFlashSalePrice(originalPrice, discountPercent) {
  assert(discountPercent >= 5 && discountPercent <= 90, 'Phần trăm sale phải từ 5% đến 90%');
  return Math.round(originalPrice * (1 - discountPercent / 100));
}

// Helper xét duyệt Flash Sale từ Admin
function processFlashSaleApproval(request, decision, product) {
  if (decision === 'APPROVE') {
    return {
      updatedRequest: { ...request, status: 'APPROVED' },
      updatedProduct: {
        ...product,
        isFlashSale: true,
        flashSalePrice: request.flashPrice,
        flashSaleSlot: request.slotName
      }
    };
  } else {
    return {
      updatedRequest: { ...request, status: 'REJECTED' },
      updatedProduct: {
        ...product,
        isFlashSale: false,
        flashSalePrice: undefined,
        flashSaleSlot: undefined
      }
    };
  }
}

// Helper tính toán áp dụng Voucher (FIXED, PERCENT, FREESHIP)
function applyVoucher({ voucher, subtotal, baseShippingFee = 30000 }) {
  if (subtotal < voucher.minOrderValue) {
    return {
      success: false,
      error: `Đơn hàng tối thiểu ${voucher.minOrderValue}₫ mới đủ điều kiện áp dụng mã.`
    };
  }

  let productDiscount = 0;
  let freeshipDiscount = 0;

  if (voucher.discountType === 'FREESHIP') {
    const maxShip = voucher.freeshipMaxAmount || voucher.discountValue || baseShippingFee;
    freeshipDiscount = Math.min(baseShippingFee, maxShip);
  } else if (voucher.discountType === 'FIXED') {
    productDiscount = Math.min(subtotal, voucher.discountValue);
  } else if (voucher.discountType === 'PERCENT') {
    const raw = Math.round((subtotal * voucher.discountValue) / 100);
    productDiscount = voucher.maxDiscountAmount ? Math.min(raw, voucher.maxDiscountAmount) : raw;
    productDiscount = Math.min(productDiscount, subtotal);
  }

  const shippingFee = Math.max(0, baseShippingFee - freeshipDiscount);
  const payableAmount = Math.max(0, subtotal - productDiscount);
  const finalTotal = payableAmount + shippingFee;

  return {
    success: true,
    productDiscount,
    freeshipDiscount,
    shippingFee,
    finalTotal
  };
}

test('Flash Sale: Đăng ký sản phẩm theo mức % sale và tự động tính giá', () => {
  const originalPrice = 1000000; // 1.000.000₫
  
  // Giảm 20%
  const price20 = calculateFlashSalePrice(originalPrice, 20);
  assert.strictEqual(price20, 800000);

  // Giảm 35%
  const price35 = calculateFlashSalePrice(originalPrice, 35);
  assert.strictEqual(price35, 650000);

  // Giảm 50%
  const price50 = calculateFlashSalePrice(originalPrice, 50);
  assert.strictEqual(price50, 500000);

  // Khởi tạo yêu cầu Flash Sale luôn có trạng thái ban đầu là PENDING (Chờ duyệt)
  const request = {
    id: 'fs-01',
    shopName: 'Gia Dụng Việt',
    productId: 'p-01',
    productTitle: 'Nồi chiên không dầu',
    slotName: '⚡ Flash Sale 12:00 - 14:00',
    originalPrice,
    discountPercent: 20,
    flashPrice: price20,
    quantityCommitted: 15,
    status: 'PENDING'
  };

  assert.strictEqual(request.status, 'PENDING');
});

test('Flash Sale: Admin phê duyệt thì sản phẩm mang huy hiệu Flash Sale và cập nhật giá', () => {
  const product = {
    id: 'p-01',
    title: 'Nồi chiên không dầu Philips',
    price: 1500000,
    isFlashSale: false
  };

  const request = {
    id: 'fs-01',
    shopName: 'Gia Dụng Việt',
    productId: 'p-01',
    slotName: '⚡ Flash Sale Giờ Vàng',
    originalPrice: 1500000,
    discountPercent: 30,
    flashPrice: 1050000,
    quantityCommitted: 20,
    status: 'PENDING'
  };

  // Admin Phê duyệt
  const approved = processFlashSaleApproval(request, 'APPROVE', product);
  assert.strictEqual(approved.updatedRequest.status, 'APPROVED');
  assert.strictEqual(approved.updatedProduct.isFlashSale, true);
  assert.strictEqual(approved.updatedProduct.flashSalePrice, 1050000);
  assert.strictEqual(approved.updatedProduct.flashSaleSlot, '⚡ Flash Sale Giờ Vàng');

  // Admin Từ chối
  const rejected = processFlashSaleApproval(request, 'REJECT', approved.updatedProduct);
  assert.strictEqual(rejected.updatedRequest.status, 'REJECTED');
  assert.strictEqual(rejected.updatedProduct.isFlashSale, false);
  assert.strictEqual(rejected.updatedProduct.flashSalePrice, undefined);
});

test('Voucher của Shop: Kiểm tra mức chi tiêu tối thiểu (minOrderValue)', () => {
  const voucher = {
    id: 'vch-01',
    code: 'GIADUNG50K',
    discountType: 'FIXED',
    discountValue: 50000,
    minOrderValue: 400000
  };

  // Đơn hàng chưa đạt mức chi tiêu tối thiểu (350.000₫ < 400.000₫)
  const failResult = applyVoucher({ voucher, subtotal: 350000 });
  assert.strictEqual(failResult.success, false);
  assert.match(failResult.error, /mới đủ điều kiện/);

  // Đơn hàng đủ điều kiện (500.000₫ >= 400.000₫)
  const successResult = applyVoucher({ voucher, subtotal: 500000, baseShippingFee: 30000 });
  assert.strictEqual(successResult.success, true);
  assert.strictEqual(successResult.productDiscount, 50000);
  assert.strictEqual(successResult.shippingFee, 30000);
  assert.strictEqual(successResult.finalTotal, 480000); // (500k - 50k) + 30k = 480k
});

test('Voucher của Shop: Mã FREESHIP giảm trừ phí vận chuyển', () => {
  const freeshipVoucher = {
    id: 'vch-ship-01',
    code: 'FREESHIP30K',
    discountType: 'FREESHIP',
    discountValue: 30000,
    freeshipMaxAmount: 30000,
    minOrderValue: 150000
  };

  // Đơn 200.000₫ đủ điều kiện đơn tối thiểu 150.000₫
  const res = applyVoucher({ voucher: freeshipVoucher, subtotal: 200000, baseShippingFee: 30000 });
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.freeshipDiscount, 30000); // Giảm trọn vẹn 30.000₫ phí ship
  assert.strictEqual(res.shippingFee, 0); // Phí ship sau giảm còn 0₫
  assert.strictEqual(res.finalTotal, 200000); // 200k + 0đ = 200k
});

test('Xác thực người dùng: Bắt buộc đăng nhập tài khoản mới được đặt hàng', () => {
  function validateOrderPlacement({ currentUser, shippingAddress }) {
    if (!currentUser) {
      return { allowed: false, message: 'Vui lòng đăng nhập tài khoản để tiến hành đặt hàng!' };
    }
    if (!shippingAddress) {
      return { allowed: false, message: 'Vui lòng chọn địa chỉ nhận hàng!' };
    }
    return { allowed: true };
  }

  // Khách chưa đăng nhập (currentUser = null) -> Bị chặn đặt hàng
  const guestResult = validateOrderPlacement({ currentUser: null, shippingAddress: { id: 'addr-1' } });
  assert.strictEqual(guestResult.allowed, false);
  assert.match(guestResult.message, /đăng nhập/);

  // Người dùng đã đăng nhập -> Được phép đặt hàng
  const user = { id: 'usr-1', name: 'Nguyễn Văn A', email: 'user@nextshop.vn' };
  const userResult = validateOrderPlacement({ currentUser: user, shippingAddress: { id: 'addr-1' } });
  assert.strictEqual(userResult.allowed, true);
});
