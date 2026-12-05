import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Quy chuẩn kiểm tra hợp lệ
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const VN_PHONE_REGEX = /^(?:0|\+?84)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])[0-9]{7}$/;
const VN_NAME_REGEX = /^[\p{L}\s]{2,60}$/u;
const TAX_OR_CCCD_REGEX = /^(?:\d{9}|\d{12}|\d{10}|\d{13}|\d{10}-\d{3})$/;

describe('1. Kiểm thử định dạng đầu vào (Input Validation)', () => {
  it('Email hợp lệ và không hợp lệ', () => {
    assert.equal(EMAIL_REGEX.test('customer@nextshop.vn'), true);
    assert.equal(EMAIL_REGEX.test('admin@nextshop.vn'), true);
    assert.equal(EMAIL_REGEX.test('nguyen.van.a@gmail.com'), true);
    assert.equal(EMAIL_REGEX.test('sai-dinh-dang'), false);
    assert.equal(EMAIL_REGEX.test('test@'), false);
    assert.equal(EMAIL_REGEX.test('test@domain'), false);
  });

  it('Số điện thoại di động Việt Nam (10 số, đầu số hợp lệ)', () => {
    assert.equal(VN_PHONE_REGEX.test('0988123456'), true);
    assert.equal(VN_PHONE_REGEX.test('0388555777'), true);
    assert.equal(VN_PHONE_REGEX.test('0701234567'), true);
    assert.equal(VN_PHONE_REGEX.test('0123456789'), false); // Đầu số 11 số cũ
    assert.equal(VN_PHONE_REGEX.test('123456789'), false); // Thiếu số 0 đầu
    assert.equal(VN_PHONE_REGEX.test('098812345'), false); // Chỉ có 9 số
  });

  it('Họ và tên tiếng Việt (Có dấu Unicode, không chứa số/kí tự lạ)', () => {
    assert.equal(VN_NAME_REGEX.test('Nguyễn Văn Mua'), true);
    assert.equal(VN_NAME_REGEX.test('Trần Thị Ánh Tuyết'), true);
    assert.equal(VN_NAME_REGEX.test('Đỗ Đức Trọng'), true);
    assert.equal(VN_NAME_REGEX.test('Nguyễn Văn 123'), false); // Chứa số
    assert.equal(VN_NAME_REGEX.test('User@Admin'), false); // Chứa ký tự đặc biệt
  });

  it('Mã số thuế doanh nghiệp & CCCD', () => {
    assert.equal(TAX_OR_CCCD_REGEX.test('001202012345'), true); // CCCD 12 số
    assert.equal(TAX_OR_CCCD_REGEX.test('0108998877'), true); // MST 10 số
    assert.equal(TAX_OR_CCCD_REGEX.test('0108998877-001'), true); // MST chi nhánh 13 số
    assert.equal(TAX_OR_CCCD_REGEX.test('12345'), false); // Quá ngắn
    assert.equal(TAX_OR_CCCD_REGEX.test('MST-123456'), false); // Chứa chữ cái
  });

  it('Kiểm thử Đăng ký mở shop: Mô tả shop, Giờ mở/đóng cửa, Địa chỉ lấy hàng', () => {
    // 1. Mô tả shop tối thiểu 10 ký tự, tối đa 500 ký tự
    const validDesc = 'Chuyên cung cấp đồ gia dụng nhà bếp thông minh và nồi chiên không dầu chính hãng';
    const shortDesc = 'Shop tốt';
    assert.equal(validDesc.trim().length >= 10 && validDesc.trim().length <= 500, true);
    assert.equal(shortDesc.trim().length >= 10, false);

    // 2. Giờ mở / đóng cửa hợp lệ
    const openTime = '08:00';
    const closeTime = '22:00';
    const sameTime = '08:00';
    assert.equal(Boolean(openTime && closeTime && openTime !== closeTime), true);
    assert.equal(Boolean(openTime && sameTime && openTime !== sameTime), false);

    // 3. Địa chỉ kho lấy hàng
    const validAddress = 'Số 25, Phố Huế, Phường Hàng Bài, Hoàn Kiếm, Hà Nội';
    const invalidAddress = '123';
    assert.equal(validAddress.length >= 5 && !/^[0-9\s,.-]+$/.test(validAddress), true);
    assert.equal(invalidAddress.length >= 5, false);
  });
});
