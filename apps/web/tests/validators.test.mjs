import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as validators from '../src/utils/validators.ts';

/** Mỗi dòng: tên hàm, giá trị hợp lệ, giá trị bị từ chối. */
const CASES = [
  ['validateEmail',
    ['customer@nextshop.vn', '  nguyen.van.a@gmail.com '],
    ['', 'sai-dinh-dang', 'test@', 'test@domain', `${'a'.repeat(100)}@gmail.com`]],
  ['validatePhone',
    ['0988123456', '0388 555 777', '+84701234567', '0912.888.777'],
    ['', '0123456789', '123456789', '098812345']],
  ['validateFullName',
    ['Nguyễn Văn Mua', 'Trần Thị Ánh Tuyết', 'Đỗ Đức Trọng'],
    ['', 'A', 'Nguyễn Văn 123', 'User@Admin', 'a'.repeat(61)]],
  ['validateAddressLine', ['Số 25, Phố Huế'], ['', '123', '12345, 678', 'a'.repeat(151)]],
  ['validateAdministrativeArea', ['Hà Nội'], ['', 'H', 'a'.repeat(61)]],
  ['validateTaxOrCitizenId',
    ['001202012345', '0108998877', '0108998877-001'],
    ['', '12345', 'MST-123456']],
  ['validateShopName', ['Gia Dụng Việt'], ['', 'AB', '<script>', 'a'.repeat(61)]],
  ['validateShopDescription', ['Chuyên đồ gia dụng nhà bếp'], ['', 'Shop tốt', 'a'.repeat(501)]],
];

for (const [name, valid, invalid] of CASES) {
  test(`${name}: nhận giá trị đúng, từ chối giá trị sai kèm lời nhắn`, () => {
    for (const value of valid) assert.equal(validators[name](value).isValid, true, value);
    for (const value of invalid) {
      const result = validators[name](value);
      assert.equal(result.isValid, false, value);
      assert.ok(result.message);
    }
  });
}

test('validateOperatingHours: giờ mở và đóng cửa phải đủ và khác nhau', () => {
  assert.equal(validators.validateOperatingHours('08:00', '22:00').isValid, true);
  assert.equal(validators.validateOperatingHours('08:00', '08:00').isValid, false);
  assert.equal(validators.validateOperatingHours('08:00', undefined).isValid, false);
});
