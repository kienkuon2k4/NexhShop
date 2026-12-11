import { z } from 'zod';

export const SHOP_CATEGORIES = ['giadung', 'thoitrang', 'dientu', 'phukien', 'mypham', 'mebe', 'bachhoa'] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

export const SHOP_CATEGORY_LABELS: Record<ShopCategory, string> = {
  giadung: 'Gia Dụng & Bếp',
  thoitrang: 'Thời Trang & Sneaker',
  dientu: 'Điện Tử & Thiết Bị Số',
  phukien: 'Balo, Túi Xách & Phụ Kiện',
  mypham: 'Mỹ Phẩm & Sắc Đẹp',
  mebe: 'Mẹ & Bé',
  bachhoa: 'Bách Hóa Tiêu Dùng',
};

// Cùng quy tắc với utils/validators.ts của web.
const VN_PHONE = /^(?:0|\+?84)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])[0-9]{7}$/;
const TAX_OR_CCCD = /^(?:\d{9}|\d{12}|\d{10}|\d{13}|\d{10}-\d{3})$/;
const UNSAFE_CHARS = /[<>{}[\]\\^~`]/;

const safeText = (label: string, min: number, max: number) => z.string().trim()
  .min(min, `${label} phải có tối thiểu ${min} ký tự.`)
  .max(max, `${label} không được vượt quá ${max} ký tự.`)
  .refine(value => !UNSAFE_CHARS.test(value), `${label} chứa ký tự không hợp lệ.`);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ hoạt động không hợp lệ.');

export const shopApplicationInputSchema = z.object({
  shopName: safeText('Tên gian hàng', 3, 60),
  description: safeText('Mô tả gian hàng', 10, 500),
  category: z.enum(SHOP_CATEGORIES, { message: 'Ngành hàng không hợp lệ.' }),
  phone: z.string().transform(value => value.replace(/[\s.-]/g, '')).pipe(z.string().regex(VN_PHONE,
    'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng các đầu số hợp lệ của Việt Nam.')),
  taxOrId: z.string().transform(value => value.replace(/\s/g, '')).pipe(z.string().regex(TAX_OR_CCCD,
    'Mã số thuế hoặc CCCD không đúng định dạng (CCCD gồm 12 chữ số, hoặc MST gồm 10-13 chữ số).')),
  address: z.string().trim().min(5, 'Địa chỉ kho lấy hàng quá ngắn.').max(150),
  openTime: time.default('08:00'),
  closeTime: time.default('22:00'),
}).refine(value => value.openTime !== value.closeTime, {
  message: 'Giờ mở cửa và đóng cửa không được trùng nhau.',
  path: ['closeTime'],
});
/** Thông tin gian hàng người bán tự sửa được (hiện trên trang gian hàng). */
export const shopProfileSchema = z.object({
  description: safeText('Mô tả gian hàng', 10, 500),
  openTime: time,
  closeTime: time,
}).refine(value => value.openTime !== value.closeTime, {
  message: 'Giờ mở cửa và đóng cửa không được trùng nhau.',
  path: ['closeTime'],
});
export type ShopProfile = z.infer<typeof shopProfileSchema>;

export type ShopApplicationInput = z.input<typeof shopApplicationInputSchema>;

export const rejectShopApplicationSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export type ShopApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ShopApplicationDto = {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  shopName: string;
  description: string;
  category: ShopCategory;
  phone: string;
  taxOrId: string;
  address: string;
  openTime: string;
  closeTime: string;
  status: ShopApplicationStatus;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
};

export type ShopDto = {
  sellerId: string;
  shopName: string;
  description: string | null;
  category: ShopCategory;
  pickupAddress: string | null;
  phone: string | null;
  openTime: string;
  closeTime: string;
  rating: number;
  isMall: boolean;
  joinedAt: string;
  /** Chỉ có trong danh sách của quản trị viên. */
  owner?: { name: string; email: string };
};

/** Gian hàng như người mua thấy: không có số điện thoại và địa chỉ kho. */
export type PublicShopDto = Pick<ShopDto, 'sellerId' | 'shopName' | 'description' | 'category' | 'openTime' | 'closeTime' | 'isMall' | 'joinedAt'> & {
  productCount: number;
  soldCount: number;
  reviewsCount: number;
  /** Điểm trung bình các đánh giá sản phẩm của shop; null: chưa có đánh giá. */
  rating: number | null;
};
