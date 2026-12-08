// Nạp tài khoản demo (mật khẩu 123456) và sổ địa chỉ của khách demo. Chạy lại nhiều lần không tạo bản trùng.
// Giữ nguyên id cũ (usr-seller-01...) vì dữ liệu sản phẩm, shop và đơn demo của core gắn theo các id này.
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';
import { hashPassword } from '../domain/passwords.ts';
import { createAddress, createUser, findUserById, type AddressFields } from '../data/repository.ts';

const DEMO_PASSWORD = '123456';

const users = [
  { id: 'usr-admin-01', name: 'Quản Trị Viên Tối Cao', role: 'ADMIN', phone: '0901 888 999', emails: ['admin@nextshop.vn'] },
  { id: 'usr-seller-01', name: 'Shop Gia Dụng Việt', role: 'SELLER', phone: '0912 888 777', emails: ['seller@nextshop.vn'] },
  { id: 'usr-seller-02', name: 'NextStreet Fashion Store', role: 'SELLER', phone: '0933 666 888', emails: ['fashion@nextshop.vn', 'thoitrang@nextshop.vn'] },
  { id: 'usr-seller-03', name: 'TechZone Phụ Kiện Store', role: 'SELLER', phone: '0977 111 222', emails: ['tech@nextshop.vn', 'dientu@nextshop.vn'] },
  { id: 'usr-seller-04', name: 'NextTravel Balo Store', role: 'SELLER', phone: '0944 555 333', emails: ['travel@nextshop.vn', 'phukien@nextshop.vn'] },
  { id: 'usr-cust-01', name: 'Nguyễn Văn Mua', role: 'CUSTOMER', phone: '0988 123 456', emails: ['customer@nextshop.vn'] },
] as const;

const customerAddresses: Array<AddressFields & { id: string }> = [
  {
    id: 'addr-01', receiverName: 'Nguyễn Văn Mua', phone: '0988 123 456', addressLine: 'Số 18, Ngõ 86 Cầu Giấy',
    ward: 'Phường Quan Hoa', district: 'Quận Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
  },
  {
    id: 'addr-02', receiverName: 'Nguyễn Văn Mua (Văn Phòng Tech)', phone: '0912 345 678',
    addressLine: 'Tầng 5, Tòa Nhà Keangnam Landmark 72, Đường Phạm Hùng', ward: 'Phường Mễ Trì',
    district: 'Quận Nam Từ Liêm', city: 'Hà Nội', label: 'WORK', isDefault: false,
  },
];

const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
try {
  await migrate(db, console.log);
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const user of users) {
    if (await findUserById(db, user.id)) continue;
    const [primary, ...aliases] = user.emails;
    await createUser(db, { id: user.id, email: primary, name: user.name, role: user.role, phone: user.phone, passwordHash });
    for (const alias of aliases) {
      await db.query(`INSERT INTO identity.user_emails (email, user_id) VALUES ($1, $2)`, [alias, user.id]);
    }
    console.log(`Tạo tài khoản ${user.emails.join(', ')} (${user.role})`);
  }
  for (const { id, ...address } of customerAddresses) {
    const exists = await db.query(`SELECT 1 FROM identity.shipping_addresses WHERE id = $1`, [id]);
    if (!exists.rowCount) await createAddress(db, 'usr-cust-01', address, id);
  }
  console.log(`Identity: xong. Mật khẩu mọi tài khoản demo: ${DEMO_PASSWORD}`);
} finally {
  await db.end();
}
