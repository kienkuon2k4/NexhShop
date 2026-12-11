import assert from 'node:assert/strict';
import { test } from 'node:test';
import { financeCsv, shopFinances, sumFinances } from './platform-finance.ts';

const order = extra => ({ status: 'DELIVERED', sellerId: 'a', shopName: 'Shop A', totalPrice: 100_000, commissionFee: 8_000, items: [{ quantity: 2 }], returns: [], ...extra });
const shops = [{ sellerId: 'a', shopName: 'Shop A' }, { sellerId: 'b', shopName: 'Shop B' }];

test('cộng theo gian hàng; bỏ đơn hủy và đơn chưa thanh toán', () => {
  const rows = shopFinances(shops, [
    order(), order({ status: 'PENDING', totalPrice: 50_000, commissionFee: 4_000 }),
    order({ status: 'CANCELLED' }), order({ status: 'AWAITING_PAYMENT' }),
    order({ sellerId: 'b', totalPrice: 900_000, commissionFee: 45_000 }),
  ]);
  assert.deepEqual(rows.map(row => [row.sellerId, row.orders, row.items, row.gmv, row.commission]),
    [['b', 1, 2, 900_000, 45_000], ['a', 2, 4, 150_000, 12_000]]);
  assert.equal(sumFinances(rows).gmv, 1_050_000);
});

test('chỉ tính tiền hoàn của yêu cầu đã duyệt; gian hàng chưa có đơn vẫn hiện', () => {
  const rows = shopFinances(shops, [order({ returns: [{ status: 'APPROVED', refundAmount: 30_000 }, { status: 'REJECTED', refundAmount: 9 }] })]);
  assert.equal(rows[0].refunded, 30_000);
  assert.equal(rows[1].gmv, 0);
});

test('CSV: có dòng tổng, thoát dấu nháy, chặn công thức Excel', () => {
  const csv = financeCsv(shopFinances([{ sellerId: 'x', shopName: '=HYPERLINK("http://x")' }], []));
  assert.match(csv, /^﻿Gian hàng/);
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/x""\)"/);
  assert.match(csv, /"Toàn sàn",0,0,0,0,0$/);
});
