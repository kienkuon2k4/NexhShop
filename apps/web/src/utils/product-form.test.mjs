import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_PRODUCT_FORM, productFormOf, readProductForm, slugOf } from './product-form.ts';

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

const VARIANTS = { hasVariants: true, variantName: 'Size', variants: [{ label: 'L', price: '350000' }, { label: ' M ', price: '299000' }] };

test('nhiều phân loại: giá bán là giá thấp nhất, bỏ qua ô giá chung', () => {
  const { draft } = read({ ...VARIANTS, price: '' });
  assert.equal(draft.price, 299_000);
  assert.deepEqual(draft.variants, { name: 'Size', options: [{ label: 'L', price: 350_000 }, { label: 'M', price: 299_000 }] });
});

test('tắt phân loại thì không gửi phân loại', () => {
  assert.equal(read({ ...VARIANTS, hasVariants: false }).draft.variants, undefined);
});

test('báo lỗi phân loại', () => {
  assert.match(error({ ...VARIANTS, variantName: ' ' }), /tên nhóm phân loại/);
  assert.match(error({ ...VARIANTS, variants: [] }), /ít nhất một phân loại/);
  assert.match(error({ ...VARIANTS, variants: [{ label: '', price: '1000' }] }), /thứ 1 chưa có tên/);
  assert.match(error({ ...VARIANTS, variants: [{ label: 'M', price: '1000' }, { label: 'm', price: '2000' }] }), /"m" bị trùng/);
  assert.match(error({ ...VARIANTS, variants: [{ label: 'M', price: '' }] }), /"M": Giá bán phải là/);
});

test('mở sản phẩm ra sửa rồi lưu lại thì giữ nguyên nội dung', () => {
  const product = {
    id: 'ao', title: 'Áo polo nam', brand: 'Coolmate', category: 'thoitrang', categoryName: 'Thời Trang & Sneaker', price: 299_000,
    originalPrice: 450_000, image: '/a.webp', gallery: ['/a.webp', '/b.webp'], bulletPoints: ['Mềm', 'Mát'], fullDescription: 'Mô tả',
    variants: { name: 'Size', options: [{ label: 'M', price: 299_000 }, { label: 'L', price: 350_000 }] }, stockQuantity: 7,
  };
  const { draft } = readProductForm(productFormOf(product), 'Shop Áo');
  const { id, stockQuantity, ...content } = product;
  assert.deepEqual(draft, { ...content, stock: stockQuantity });
  assert.equal(id, 'ao');
});

test('đường dẫn không dấu, kèm hậu tố chống trùng', () => {
  assert.equal(slugOf('Nồi Chiên Đa Năng 6.5L!', 'x1'), 'noi-chien-da-nang-6-5l-x1');
  assert.equal(slugOf('???', 'x1'), 'x1');
});
