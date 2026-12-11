// Nạp hội thoại demo cho môi trường dev. Chạy lại nhiều lần không tạo bản trùng.
// Id tài khoản demo (usr-cust-01...) cố định, khớp với seed của identity.
import { createDb, ensureDatabase, type Db } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';
import { seedConversation } from '../data/repository.ts';
import { seedChat } from '../data/shop-chat.ts';

/** Hai hội thoại hỗ trợ mẫu (giống bản demo cũ); không ghi đè nếu tài khoản đã có hội thoại. */
async function seedSupport(db: Db) {
  await seedConversation(db, 'usr-cust-01', [
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 32,
      text: 'Cho mình hỏi đơn hàng Nồi chiên không dầu Philips của mình khi nào giao tới Cầu Giấy ạ?' },
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 30,
      text: 'Mình cần đổi địa chỉ giao hàng gấp, nhờ quản trị viên hỗ trợ ạ!' },
  ], 1);
  await seedConversation(db, 'usr-seller-01', [
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 80,
      text: 'Chào Ban Quản Trị Sàn, shop mình muốn đăng ký tham gia chương trình Flash Sale sắp tới thì cần những điều kiện gì ạ?' },
    { sender: 'agent', senderName: 'Quản Trị Viên Sàn', minutesAgo: 77,
      text: 'Chào Shop Gia Dụng Việt! Điều kiện Flash Sale: giảm giá tối thiểu 5% và cam kết đủ số suất. Shop vào Khuyến mãi > Flash sale để đăng ký, quản trị viên sẽ duyệt.' },
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 75,
      text: 'Dạ cảm ơn Ban Quản Trị! Mình vừa thêm sản phẩm vào kho, nhờ Admin duyệt giùm nhé.' },
  ], 1);
}

/** Một cuộc trò chuyện mẫu giữa người mua và shop, tin cuối shop chưa đọc. */
async function seedShopChat(db: Db) {
  await seedChat(db, 'usr-cust-01', 'usr-seller-01', [
    { sender: 'BUYER', minutesAgo: 65, text: 'Shop ơi, nồi chiên Philips bảo hành bao lâu ạ?' },
    { sender: 'SELLER', minutesAgo: 60, text: 'Chào bạn, sản phẩm bảo hành chính hãng 24 tháng nhé.' },
    { sender: 'BUYER', minutesAgo: 20, text: 'Bản kèm khay nướng còn hàng không shop?' },
  ]);
}

const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
try {
  await migrate(db);
  await seedSupport(db);
  await seedShopChat(db);
  console.log('Chat: đã nạp hội thoại demo');
} finally {
  await db.end();
}
