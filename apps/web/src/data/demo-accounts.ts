import type { ShopRegistrationRequest } from '@/types';

// Hồ sơ mở gian hàng mẫu, do seed-demo của service core nạp vào.
export const DEMO_SHOP_APPLICATIONS: Array<ShopRegistrationRequest & { id: string; userEmail: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; createdAt: string }> = [
  {
    id: 'req-01',
    userEmail: 'customer@nextshop.vn',
    shopName: 'Thời Trang NextStreet Hub',
    description: 'Chuyên cung cấp quần áo streetwear, áo thun unisex và phụ kiện thời trang giới trẻ chất lượng cao.',
    category: 'thoitrang',
    phone: '0988 777 666',
    taxOrId: '0109988776',
    address: 'Số 25, Phố Huế, Hoàn Kiếm, Hà Nội',
    openTime: '08:30',
    closeTime: '21:30',
    status: 'PENDING',
    createdAt: 'Hôm nay, 11:30'
  }
];
