import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_PRODUCT_FORM, productFormOf, readProductForm, slugOf, stockChanges, withLiveStock } from './product-form.ts';

const FORM = { ...EMPTY_PRODUCT_FORM, title: '  Áo polo nam  ', category: 'thoitrang', price: '299000', stock: '10' };
const read = overrides => readProductForm({ ...FORM, ...overrides }, 'Shop Áo');
const error = overrides => read(overrides).error;

test('form tối thiểu: thương hiệu mặc định là tên shop, không tự bịa giá gốc hay ảnh', () => {
  assert.deepEqual(read().draft, {
    title: 'Áo polo nam', brand: 'Shop Áo', category: 'thoitrang', categoryName: 'Thời Trang & Sneaker', price: 299_000,
    originalPrice: undefined, variants: undefined, image: undefined, gallery: [], bulletPoints: [], fullDescription: undefined,
    stock: 10,
  });
});

test('ảnh đầu là ảnh bìa; đặc điểm tách theo dòng, bỏ dòng trống', () => {
  const { draft } = read({ images: ['/a.webp', '/b.webp'], bulletPoints: ' Mềm \n\n Mát ', description: ' Mô tả ' });
  assert.equal(draft.image, '/a.webp');
  assert.deepEqual(draft.gallery, ['/a.webp', '/b.webp']);
  assert.deepEqual(draft.bulletPoints, ['Mềm', 'Mát']);
  assert.equal(draft.fullDescription, 'Mô tả');
});

test('báo lỗi các ô sai', () => {
  assert.match(error({ title: 'abc' }), /tối thiểu 5 ký tự/);
  assert.match(error({ price: '' }), /con số hợp lệ/);
  assert.match(error({ price: '500' }), /tối thiểu/);
  assert.match(error({ price: '1000.5' }), /số nguyên/);
  assert.match(error({ originalPrice: '299000' }), /cao hơn giá bán/);
  assert.match(error({ stock: '' }), /Hãy nhập số lượng/);
  assert.match(error({ stock: '-1' }), /không âm/);
  assert.match(error({ images: Array(13).fill('/a.webp') }), /Tối đa 12 ảnh/);
});

const VARIANTS = { hasVariants: true, variantName: 'Size', variants: [
  { label: 'L', price: '350000', stock: '4' }, { label: ' M ', price: '299000', stock: '6' },
] };

test('nhiều phân loại: giá bán là giá thấp nhất, tồn kho là tổng, bỏ qua ô giá và tồn kho chung', () => {
  const { draft } = read({ ...VARIANTS, price: '', stock: '' });
  assert.equal(draft.stock, 10);
  assert.equal(draft.price, 299_000);
  assert.deepEqual(draft.variants, { name: 'Size', options: [
    { label: 'L', price: 350_000, stockQuantity: 4 }, { label: 'M', price: 299_000, stockQuantity: 6 },
  ] });
});

test('tắt phân loại thì không gửi phân loại', () => {
  assert.equal(read({ ...VARIANTS, hasVariants: false }).draft.variants, undefined);
});

test('báo lỗi phân loại', () => {
  assert.match(error({ ...VARIANTS, variantName: ' ' }), /tên nhóm phân loại/);
  assert.match(error({ ...VARIANTS, variants: [] }), /ít nhất một phân loại/);
  assert.match(error({ ...VARIANTS, variants: [{ label: '', price: '1000' }] }), /thứ 1 chưa có tên/);
  assert.match(error({ ...VARIANTS, variants: [{ label: 'M', price: '1000', stock: '1' }, { label: 'm', price: '2000', stock: '1' }] }), /"m" bị trùng/);
  assert.match(error({ ...VARIANTS, variants: [{ label: 'M', price: '' }] }), /"M": Giá bán phải là/);
  assert.match(error({ ...VARIANTS, variants: [{ label: 'M', price: '1000', stock: '' }] }), /"M": Hãy nhập số lượng/);
});

test('mở sản phẩm ra sửa rồi lưu lại thì giữ nguyên nội dung', () => {
  const product = {
    id: 'ao', title: 'Áo polo nam', brand: 'Coolmate', category: 'thoitrang', categoryName: 'Thời Trang & Sneaker', price: 299_000,
    originalPrice: 450_000, image: '/a.webp', gallery: ['/a.webp', '/b.webp'], bulletPoints: ['Mềm', 'Mát'], fullDescription: 'Mô tả',
    variants: { name: 'Size', options: [
      { label: 'M', price: 299_000, stockQuantity: 5 }, { label: 'L', price: 350_000, stockQuantity: 2 },
    ] }, stockQuantity: 7,
  };
  const { draft } = readProductForm(productFormOf(product), 'Shop Áo');
  const { id, stockQuantity, ...content } = product;
  assert.deepEqual(draft, { ...content, stock: stockQuantity });
  assert.equal(id, 'ao');
});

test('sửa tồn kho: chỉ gửi phần chênh lệch của phân loại đang bán', () => {
  const of = (...stocks) => ({ name: 'Size', options: stocks.map(([label, stockQuantity]) => ({ label, price: 1_000, stockQuantity })) });
  const base = { stockQuantity: 7, variants: of(['M', 5], ['L', 2]) };
  assert.deepEqual(stockChanges(base, { stock: 16, variants: of(['M', 5], ['L', 1], ['XL', 10]) }), [{ variant: 'L', delta: -1 }]);
  assert.deepEqual(stockChanges(base, { stock: 9 }), [{ delta: 2 }]);
  assert.deepEqual(stockChanges({ stockQuantity: 7 }, { stock: 3, variants: of(['M', 3]) }), []);
  assert.deepEqual(withLiveStock({ variants: of(['M', 9], ['XL', 4]) }, base), { stockQuantity: 7, variants: of(['M', 5], ['XL', 4]) });
});

test('đường dẫn không dấu, kèm hậu tố chống trùng', () => {
  assert.equal(slugOf('Nồi Chiên Đa Năng 6.5L!', 'x1'), 'noi-chien-da-nang-6-5l-x1');
  assert.equal(slugOf('???', 'x1'), 'x1');
});
