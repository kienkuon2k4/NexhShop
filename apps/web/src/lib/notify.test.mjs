// Chạy: node --test src/lib/notify.test.mjs
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

const { confirmDialog, dismissNotice, getDialog, getNotices, notify, promptDialog, subscribeNotices } = await import('./notify.ts');
const messages = () => getNotices().map(notice => notice.message);

beforeEach(() => getNotices().forEach(notice => dismissNotice(notice.id)));

test('báo lỗi lấy message của Error, không có thì dùng câu dự phòng', () => {
  notify.error(new Error('Hết hàng'), 'Lỗi');
  notify.error({ lạ: true }, 'Không lưu được');
  notify.error('Chuỗi lỗi');
  assert.deepEqual(messages(), ['Hết hàng', 'Không lưu được', 'Chuỗi lỗi']);
  assert.ok(getNotices().every(notice => notice.tone === 'error'));
});

test('báo liên tiếp cùng key thì gộp vào một thông báo và đếm số lần', () => {
  const text = count => (count > 1 ? `Đã thêm ${count} sản phẩm` : 'Đã thêm "Nồi"');
  notify.success(text, { key: 'cart' });
  notify.success('khác');
  notify.success(text, { key: 'cart' });
  notify.success(text, { key: 'cart' });
  assert.deepEqual(messages(), ['khác', 'Đã thêm 3 sản phẩm']);
});

test('chỉ giữ vài thông báo mới nhất; đóng được từng cái; có báo cho giao diện', () => {
  let changed = 0;
  const unsubscribe = subscribeNotices(() => changed++);
  for (let i = 1; i <= 6; i++) notify.info(`tin ${i}`);
  assert.deepEqual(messages(), ['tin 3', 'tin 4', 'tin 5', 'tin 6']);
  dismissNotice(getNotices()[0].id);
  assert.deepEqual(messages(), ['tin 4', 'tin 5', 'tin 6']);
  assert.equal(changed, 7);
  unsubscribe();
});

test('hộp thoại: trả kết quả rồi đóng; mở chồng thì hiện lần lượt', async () => {
  const first = confirmDialog({ title: 'Xóa?' });
  const second = promptDialog({ title: 'Lý do?', label: 'Lý do' });
  assert.equal(getDialog().title, 'Xóa?');
  getDialog().resolve(true);
  assert.equal(await first, true);
  assert.equal(getDialog().title, 'Lý do?');
  getDialog().resolve(null);
  assert.equal(await second, null);
  assert.equal(getDialog(), null);
});
