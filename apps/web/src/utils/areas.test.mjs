import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const { areaKey, areaSlug, findArea } = await import('./areas.ts');
const { PROVINCES } = await import('../components/address/provinces.ts');
const dir = new URL('../../public/dia-gioi/', import.meta.url);
const wardsOf = province => JSON.parse(readFileSync(new URL(`${areaSlug(province)}.json`, dir), 'utf8'));

test('tên khu vực: bỏ tiền tố và dấu để so khớp', () => {
  for (const name of ['Phường Cầu Giấy', 'cầu giấy', ' Cau  Giay ', 'CẦU GIẤY']) assert.equal(areaKey(name), 'cau giay', name);
  assert.equal(areaKey('Đặc khu Vân Đồn'), 'van don');
  assert.equal(areaSlug('TP. Hồ Chí Minh'), 'ho-chi-minh');
});

test('tìm khu vực: tên đầy đủ, tên rút gọn, không dấu; trùng tên thì không đoán', () => {
  const wards = ['Phường Hiệp Hòa', 'Xã Hiệp Hòa', 'Phường Cầu Giấy', "Xã M'Drắk"];
  assert.equal(findArea(wards, 'xã hiệp hòa'), 'Xã Hiệp Hòa');
  assert.equal(findArea(wards, 'Hiệp Hòa'), undefined);
  assert.equal(findArea(wards, 'cau giay'), 'Phường Cầu Giấy');
  assert.equal(findArea(wards, 'Xã M’Drắk'), "Xã M'Drắk");
  assert.equal(findArea(wards, 'Quan Hoa'), undefined);
  assert.equal(findArea(wards, ' '), undefined);
  assert.equal(findArea(PROVINCES, 'thành phố hồ chí minh'), 'TP. Hồ Chí Minh');
  assert.equal(findArea(PROVINCES, 'ha noi'), 'Hà Nội');
  // Tỉnh đã sáp nhập không còn trong danh mục.
  assert.equal(findArea(PROVINCES, 'Bình Dương'), undefined);
});

test('dữ liệu: 34 tỉnh thành, mỗi tỉnh một file, 3.321 phường xã đúng loại và không trùng', () => {
  assert.equal(PROVINCES.length, 34);
  assert.deepEqual(readdirSync(dir).sort(), PROVINCES.map(name => `${areaSlug(name)}.json`).sort());
  let total = 0;
  for (const province of PROVINCES) {
    const wards = wardsOf(province);
    total += wards.length;
    assert.equal(new Set(wards).size, wards.length, province);
    for (const ward of wards) assert.match(ward, /^(Phường|Xã|Đặc khu) \S/, province);
    // Tên đầy đủ luôn tìm ra đúng chính nó.
    for (const ward of wards) assert.equal(findArea(wards, ward), ward);
  }
  assert.equal(total, 3321);
});

test('dữ liệu đã có các thay đổi năm 2026 (Đồng Nai, Bắc Ninh)', () => {
  assert.equal(wardsOf('Hà Nội').length, 126);
  for (const [province, wards, count] of [['Đồng Nai', 33, 'Phường Long Thành'], ['Bắc Ninh', 45, 'Phường Yên Phong']]) {
    const list = wardsOf(province);
    assert.equal(list.filter(ward => ward.startsWith('Phường ')).length, wards, province);
    assert.ok(list.includes(count), count);
  }
});
