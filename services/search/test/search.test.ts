import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { PRODUCT_CHANGED, type SearchProductDto } from '@nextshop/contracts';
import { isTransientError } from '@nextshop/platform/transient';
import { buildApp } from '../src/app.ts';
import { DEV_MEILI_KEY, loadConfig } from '../src/config.ts';
import { normalizeVietnamese } from '../src/domain/documents.ts';
import { indexerHandlers, reindexAll, syncProducts, type CatalogSource } from '../src/events/indexer.ts';
import { Meili } from '../src/clients/meili.ts';

// Meilisearch thật (npm run infra:up). Mỗi lần chạy một index riêng, xóa khi xong.
const MEILI_URL = process.env.TEST_MEILI_URL ?? 'http://localhost:7700';
const MEILI_KEY = process.env.MEILI_MASTER_KEY ?? DEV_MEILI_KEY;
const INDEX = `test_${randomUUID().slice(0, 8)}`;

const product = (id: string, fields: Partial<SearchProductDto>): SearchProductDto => ({
  id, title: id, brand: '', category: 'giadung', categoryName: 'Gia dụng', shopName: 'Shop Gia Dụng Việt',
  sellerId: 'usr-seller-01', bulletPoints: [], description: '', price: 100_000, rating: 4, isSponsored: false,
  isFlashSale: false, updatedAt: '2026-12-01T00:00:00.000Z', ...fields,
});

const FIXTURES: SearchProductDto[] = [
  product('fryer', { title: 'Nồi chiên không dầu Philips 6.5L', brand: 'Philips', price: 2_490_000, rating: 4.8 }),
  product('rice', { title: 'Nồi cơm điện tử Toshiba 1.8L', brand: 'Toshiba', price: 1_290_000, rating: 4.6 }),
  product('polo', {
    title: 'Áo polo nam Coolmate', brand: 'Coolmate', category: 'thoitrang', categoryName: 'Thời trang',
    shopName: 'NextStreet Fashion Store', sellerId: 'usr-seller-02', price: 199_000, rating: 4.9,
  }),
  product('headphone', {
    title: 'Tai nghe chống ồn Sony WH-1000XM5', brand: 'Sony', category: 'dientu', categoryName: 'Điện tử',
    shopName: 'TechZone', sellerId: 'usr-seller-03', price: 6_990_000, rating: 4.7,
    bulletPoints: ['Chống ồn chủ động', 'Pin 30 giờ'],
  }),
  // Hai đèn giống hệt nhau về chữ: sản phẩm tài trợ đứng trước.
  product('lamp-plain', { title: 'Đèn bàn học LED chống cận', price: 300_000, rating: 4.9 }),
  product('lamp-ads', { title: 'Đèn bàn học LED chống cận', price: 300_000, rating: 4.1, isSponsored: true }),
];

let catalog: SearchProductDto[];
const source: CatalogSource = async ids => (ids ? catalog.filter(item => ids.includes(item.id)) : catalog);
const meili = new Meili({ url: MEILI_URL, key: MEILI_KEY, index: INDEX });
const config = { ...loadConfig({ NODE_ENV: 'test' }), meiliUrl: MEILI_URL, meiliKey: MEILI_KEY, index: INDEX };
const app = await buildApp({ config, meili });

async function search(query: Record<string, string>) {
  const response = await app.inject({ method: 'GET', url: '/search', query });
  assert.equal(response.statusCode, 200, response.body);
  return response.json() as { ids: string[]; total: number; categories: Record<string, number> };
}

describe('search', () => {
  before(async () => {
    catalog = [...FIXTURES];
    assert.equal(await reindexAll(meili, source), FIXTURES.length);
  });

  beforeEach(() => {
    catalog = [...FIXTURES];
  });

  after(async () => {
    await fetch(`${MEILI_URL}/indexes/${INDEX}`, { method: 'DELETE', headers: { authorization: `Bearer ${MEILI_KEY}` } });
    await app.close();
  });

  test('chuẩn hóa tiếng Việt: bỏ dấu, đ → d', () => {
    assert.equal(normalizeVietnamese('  Đèn  BÀN Học '), 'den ban hoc');
  });

  test('tìm có dấu hay không dấu đều ra cùng kết quả; sai chính tả nhẹ vẫn ra', async () => {
    for (const q of ['nồi chiên', 'noi chien', 'NOI CHIEN', 'nồi chein', 'philps']) {
      assert.equal((await search({ q })).ids[0], 'fryer', q);
    }
    assert.equal((await search({ q: 'đèn bàn' })).ids.length, 2);
    assert.equal((await search({ q: 'den ban' })).ids.length, 2);
  });

  test('từ khóa ý định mua: "nấu ăn" ra đồ gia dụng dù tiêu đề không có chữ đó', async () => {
    const { ids } = await search({ q: 'nấu ăn' });
    assert.ok(ids.includes('fryer') && ids.includes('rice'));
    assert.ok(!ids.includes('polo') && !ids.includes('headphone'));
  });

  test('tiêu đề khớp xếp trên đặc điểm; cùng độ liên quan thì sản phẩm tài trợ đứng trước', async () => {
    assert.equal((await search({ q: 'chống ồn' })).ids[0], 'headphone');
    assert.deepEqual((await search({ q: 'đèn bàn học' })).ids, ['lamp-ads', 'lamp-plain']);
  });

  test('lọc ngành hàng, khoảng giá, sắp xếp, đếm theo ngành hàng', async () => {
    const all = await search({ q: '' });
    assert.equal(all.total, FIXTURES.length);
    assert.equal(all.categories.giadung, 4);
    const fashion = await search({ q: '', category: 'thoitrang' });
    assert.deepEqual(fashion.ids, ['polo']);
    // Cùng giá thì luật phụ (tài trợ, đánh giá) quyết định.
    const cheap = await search({ q: '', maxPrice: '400000', sort: 'price_asc' });
    assert.deepEqual(cheap.ids, ['polo', 'lamp-ads', 'lamp-plain']);
    const expensive = await search({ q: '', sort: 'price_desc', limit: '1' });
    assert.deepEqual(expensive.ids, ['headphone']);
    const invalid = await app.inject({ method: 'GET', url: '/search', query: { sort: 'gia' } });
    assert.equal(invalid.statusCode, 400);
  });

  test('sự kiện product.changed: sửa thì index theo bản mới, sản phẩm đã xóa bị gỡ; nhận lại vẫn đúng', async () => {
    const handle = indexerHandlers(meili, source)[PRODUCT_CHANGED];
    catalog = catalog.filter(item => item.id !== 'rice').map(item =>
      item.id === 'polo' ? { ...item, title: 'Áo khoác gió Coolmate' } : item);
    const event = {
      id: randomUUID(), type: PRODUCT_CHANGED, version: 1, occurredAt: new Date().toISOString(), producer: 'core',
      payload: { productIds: ['rice', 'polo'] },
    };
    await handle(event, undefined as never);
    await handle(event, undefined as never);
    assert.deepEqual((await search({ q: 'ao khoac' })).ids, ['polo']);
    assert.ok(!(await search({ q: 'toshiba' })).ids.includes('rice'));
    await syncProducts(meili, async () => FIXTURES, ['rice', 'polo']);
    assert.deepEqual((await search({ q: 'toshiba' })).ids, ['rice']);
  });

  test('dựng lại toàn bộ index: xóa sản phẩm không còn, tìm kiếm vẫn chạy', async () => {
    catalog = FIXTURES.filter(item => item.id !== 'headphone');
    assert.equal(await reindexAll(meili, source), FIXTURES.length - 1);
    assert.ok(!(await search({ q: 'sony' })).ids.includes('headphone'));
    assert.equal(await meili.count(), FIXTURES.length - 1);
    catalog = [...FIXTURES];
    await reindexAll(meili, source);
  });

  test('Meilisearch tắt: API trả 503, lỗi được coi là tạm thời (consumer thử lại, không vào DLQ)', async () => {
    const dead = new Meili({ url: 'http://127.0.0.1:9', key: MEILI_KEY, index: INDEX });
    const down = await buildApp({ config, meili: dead });
    const response = await down.inject({ method: 'GET', url: '/search', query: { q: 'nồi' } });
    assert.equal(response.statusCode, 503);
    assert.match(response.json().error.message, /tìm kiếm/);
    assert.equal((await down.inject({ method: 'GET', url: '/health' })).statusCode, 503);
    await assert.rejects(syncProducts(dead, source, ['fryer']), error => isTransientError(error));
    await down.close();
  });
});
