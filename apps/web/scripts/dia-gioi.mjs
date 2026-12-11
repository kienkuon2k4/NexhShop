// Tạo lại danh mục tỉnh/thành phố - phường/xã cho form địa chỉ (public/dia-gioi và src/components/address/provinces.ts)
// từ Danh mục hành chính của Cục Thống kê (https://danhmuchanhchinh.nso.gov.vn), tính đến ngày chạy.
// Chạy lại khi có nghị quyết sắp xếp đơn vị hành chính mới: node apps/web/scripts/dia-gioi.mjs
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { areaSlug } from '../src/utils/areas.ts';

const [, , date = new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })] = process.argv;
const response = await fetch('https://danhmuchanhchinh.nso.gov.vn/DMDVHC.asmx', {
  method: 'POST',
  headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: '"http://tempuri.org/DanhMucPhuongXa"' },
  body: `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>
    <DanhMucPhuongXa xmlns="http://tempuri.org/"><DenNgay>${date}</DenNgay><Tinh/><TenTinh/><QuanHuyen/><TenQuanHuyen/></DanhMucPhuongXa>
  </soap:Body></soap:Envelope>`,
});
if (!response.ok) throw new Error(`Cục Thống kê trả lỗi HTTP ${response.status}`);

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const field = (row, tag) => (row.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? '')
  .replace(/&\w+;/g, entity => ENTITIES[entity] ?? entity).normalize('NFC').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
const shortName = name => (name === 'Thành phố Hồ Chí Minh' ? 'TP. Hồ Chí Minh' : name.replace(/^(Thành phố|Tỉnh) /, ''));

const provinces = new Map();
for (const [, row] of (await response.text()).matchAll(/<TABLE [^>]*>(.*?)<\/TABLE>/gs)) {
  const name = shortName(field(row, 'TenTinh'));
  const city = field(row, 'TenTinh').startsWith('Thành phố');
  if (!provinces.has(name)) provinces.set(name, { name, city, wards: [] });
  // Một vài dòng của nguồn viết thường loại đơn vị ("xã Bắc Sơn").
  const ward = field(row, 'TenPhuongXa').replace(/^(phường|xã|đặc khu) /i, type => type[0].toUpperCase() + type.slice(1).toLowerCase());
  provinces.get(name).wards.push(ward);
}
const total = [...provinces.values()].reduce((sum, { wards }) => sum + wards.length, 0);
// Dịch vụ trả thiếu thì dừng, không ghi đè danh mục đang dùng.
if (provinces.size < 30 || total < 3000) throw new Error(`Dữ liệu không đủ: ${provinces.size} tỉnh thành, ${total} phường xã`);

// Thành phố lớn lên đầu cho dễ chọn, rồi các thành phố trực thuộc trung ương khác, rồi các tỉnh theo bảng chữ cái.
const FIRST = ['Hà Nội', 'TP. Hồ Chí Minh', 'Hải Phòng', 'Đà Nẵng', 'Cần Thơ', 'Huế'];
const order = ({ name, city }) => (FIRST.includes(name) ? FIRST.indexOf(name) : FIRST.length + (city ? 0 : 1));
const sorted = [...provinces.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'vi'));

const root = new URL('../', import.meta.url);
const dir = new URL('public/dia-gioi/', root);
mkdirSync(dir, { recursive: true });
for (const old of readdirSync(dir)) rmSync(new URL(old, dir));
for (const { name, wards } of sorted) {
  // Phường trước, rồi xã, rồi đặc khu; trong mỗi loại theo bảng chữ cái.
  const rank = ward => ['Phường', 'Xã', 'Đặc khu'].findIndex(type => ward.startsWith(`${type} `));
  wards.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'vi', { numeric: true }));
  writeFileSync(new URL(`${areaSlug(name)}.json`, dir), `${JSON.stringify(wards)}\n`);
}
writeFileSync(new URL('src/components/address/provinces.ts', root), `// Tạo bằng scripts/dia-gioi.mjs, không sửa tay.
/** ${sorted.length} tỉnh, thành phố (${total} phường, xã, đặc khu) theo danh mục của Cục Thống kê ngày ${date}. */
export const PROVINCES = [
${sorted.map(({ name }) => `  '${name}',`).join('\n')}
];
`);
console.log(`${sorted.length} tỉnh thành, ${total} phường xã (ngày ${date})`);
