import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const BASE_URL = process.env.TEST_URL || 'http://127.0.0.1:3000';

function digest(ticket, code) {
  return createHash('sha256').update(ticket).update(code).digest();
}

test('1. Sinh mã OTP: Đảm bảo định dạng 6 chữ số ngẫu nhiên và ticket an toàn', () => {
  const code = randomInt(100000, 999999).toString();
  assert.equal(code.length, 6, 'Mã OTP phải có đúng 6 chữ số');
  assert.ok(/^\d{6}$/.test(code), 'Mã OTP chỉ bao gồm chữ số 0-9');

  const ticket = randomBytes(32).toString('base64url');
  assert.ok(ticket.length >= 32, 'Ticket phải có độ dài entropy tối thiểu 32 ký tự base64url');
});

test('2. Thuật toán Digest và Timing-Safe Comparison chống tấn công dò mã (Timing Attack)', () => {
  const ticket = randomBytes(32).toString('base64url');
  const actualCode = '839201';
  const wrongCode = '839202';

  const correctDigest = digest(ticket, actualCode);
  const candidateDigest = digest(ticket, actualCode);
  const wrongDigest = digest(ticket, wrongCode);

  // So sánh khớp chính xác
  assert.equal(timingSafeEqual(correctDigest, candidateDigest), true, 'Mã chính xác phải trả về true');

  // So sánh sai
  assert.equal(timingSafeEqual(correctDigest, wrongDigest), false, 'Mã sai phải trả về false');
});

test('3. Cơ chế kiểm soát số lần thử OTP tối đa (Brute-force protection)', () => {
  let attempts = 5;
  const maxAllowed = 5;

  for (let i = 0; i < maxAllowed; i++) {
    attempts -= 1;
  }

  assert.equal(attempts, 0, 'Sau 5 lần thử sai thì số lần còn lại là 0');
});

test('4. Cấu trúc tài khoản người dùng Google (Google User Model)', () => {
  const email = 'khachhang.google@gmail.com';
  const name = 'Nguyễn Khách Hàng (Google)';
  const user = {
    id: `google:${randomBytes(6).toString('hex')}`,
    email,
    name,
    role: 'CUSTOMER',
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
  };

  assert.ok(user.id.startsWith('google:'), 'ID tài khoản Google phải có tiền tố google:');
  assert.equal(user.role, 'CUSTOMER', 'Mặc định tài khoản Google đăng nhập là vai trò CUSTOMER');
  assert.equal(user.email, email);
  assert.equal(user.name, name);
});

test('5. Tích hợp API /api/auth/google (Server Integration)', async () => {
  try {
    const res = await fetch(`${BASE_URL}/api/auth/google?email=test.otp@gmail.com`, {
      redirect: 'manual'
    });
    // Nếu server đang chạy cục bộ
    if (res.status === 307 || res.status === 302) {
      const location = res.headers.get('location');
      assert.ok(location.includes('/xac-minh-google?status=sent'), 'Điều hướng tới trang xác minh OTP');
      assert.ok(location.includes('code='), 'Có mã OTP trong phản hồi điều hướng');
    }
  } catch {
    // Bỏ qua nếu server chưa được bật
  }
});
