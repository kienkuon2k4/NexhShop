// Nạp hội thoại hỗ trợ demo cho môi trường dev. Chạy lại nhiều lần không tạo bản trùng.
// Id tài khoản demo (usr-cust-01...) cố định, khớp với seed của identity.
import { createDb, ensureDatabase, type Db } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';
import { seedConversation } from '../data/repository.ts';

/** Hai hội thoại hỗ trợ mẫu (giống bản demo cũ); không ghi đè nếu tài khoản đã có hội thoại. */
async function seedSupport(db: Db) {
  await seedConversation(db, 'usr-cust-01', [
    { sender: 'bot', senderName: 'NextCare Bot', minutesAgo: 35,
      text: 'Xin chào anh Mua! Tôi là Trợ lý CSKH tự động NextCare. Tôi có thể hỗ trợ gì cho anh hôm nay?' },
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 32,
      text: 'Cho mình hỏi đơn hàng Nồi chiên không dầu Philips của mình khi nào giao tới Cầu Giấy ạ?' },
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 30,
      text: 'Mình cần gặp tổng đài viên tư vấn trực tiếp để đổi địa chỉ giao hàng gấp!' },
  ], 1);
  await seedConversation(db, 'usr-seller-01', [
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 80,
      text: 'Chào Ban Quản Trị Sàn, shop mình muốn đăng ký tham gia chương trình Flash Sale sắp tới thì cần những điều kiện gì ạ?' },
    { sender: 'agent', senderName: 'Quản Trị Viên Sàn', minutesAgo: 77,
      text: 'Chào Shop Gia Dụng Việt! Điều kiện Flash Sale: giảm giá tối thiểu 15% và cam kết đủ số suất. Shop vào Marketing > Flash Sale để đăng ký, quản trị viên sẽ duyệt.' },
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 75,
      text: 'Dạ cảm ơn Ban Quản Trị! Mình vừa thêm sản phẩm vào kho, nhờ Admin duyệt giùm nhé.' },
  ], 1);
}

const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
try {
  await migrate(db);
  await seedSupport(db);
  console.log('Chat: đã nạp hội thoại hỗ trợ demo');
} finally {
  await db.end();
}
