import { z } from 'zod';
import { addressLabelSchema, userSchema } from './identity.ts';

/**
 * Hợp đồng API nội bộ (/internal/*) giữa các service: mỗi endpoint khai báo một lần ở đây.
 * - Bên gọi (consumer) gọi qua `callInternal` của platform: body được kiểm trước khi gửi, phản hồi được kiểm
 *   theo `response`; fake trong test của bên gọi cũng phải khớp schema này.
 * - Bên cung cấp (provider) có test chạy endpoint thật rồi kiểm phản hồi bằng `response` (xác minh provider).
 * Schema phản hồi chỉ liệt kê trường bên gọi dùng và không chặn trường thừa: provider thêm trường thoải mái,
 * còn đổi tên/xóa/đổi kiểu một trường đang dùng thì test của provider đỏ trước khi lên môi trường thật.
 * Thêm bên gọi mới thì ghi tên vào `consumers` và bổ sung trường nó cần vào `response`.
 */
export type InternalEndpoint<Params, Body, Response> = {
  provider: string;
  consumers: readonly string[];
  method: 'GET' | 'POST';
  /** Mẫu đường dẫn (để đọc và để đối chiếu route của provider). */
  route: string;
  path: (params: Params) => string;
  request: z.ZodType<Body>;
  response: z.ZodType<Response>;
};

const endpoint = <Params, Body, Response>(definition: InternalEndpoint<Params, Body, Response>) => definition;
const id = z.string().min(1).max(200);

/** Địa chỉ như identity trả về (không áp lại luật nhập liệu: địa chỉ cũ vẫn đọc được). */
export const internalAddressSchema = z.object({
  id: z.string(),
  receiverName: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  ward: z.string(),
  district: z.string(),
  city: z.string(),
  label: addressLabelSchema,
  isDefault: z.boolean(),
});

/** Dữ liệu tìm kiếm của một sản phẩm (core → search). */
export const searchProductSchema = z.object({
  id: z.string(),
  title: z.string(),
  brand: z.string(),
  category: z.string(),
  categoryName: z.string(),
  shopName: z.string(),
  sellerId: z.string(),
  bulletPoints: z.array(z.string()),
  description: z.string(),
  price: z.number(),
  rating: z.number(),
  isSponsored: z.boolean(),
  isFlashSale: z.boolean(),
  updatedAt: z.string(),
});

export const internalApi = {
  /** Gateway đổi cookie phiên lấy token nội bộ ngắn hạn. */
  sessionToken: endpoint({
    provider: 'identity',
    consumers: ['gateway'],
    method: 'POST',
    route: '/internal/session-token',
    path: () => '/internal/session-token',
    request: z.object({ sessionToken: z.string().min(1).max(200) }),
    response: z.object({ token: z.string().min(1), expiresIn: z.number().int().positive() }),
  }),
  /** Tên, email, vai trò của người dùng theo id. */
  usersLookup: endpoint({
    provider: 'identity',
    consumers: ['core', 'chat', 'notification'],
    method: 'POST',
    route: '/internal/users/lookup',
    path: () => '/internal/users/lookup',
    request: z.object({ ids: z.array(id).max(500) }),
    response: z.object({ users: z.array(userSchema) }),
  }),
  /** Một địa chỉ nhận hàng của người dùng (chụp vào đơn khi đặt hàng). */
  userAddress: endpoint({
    provider: 'identity',
    consumers: ['core', 'ordering'],
    method: 'GET',
    route: '/internal/users/:userId/addresses/:addressId',
    path: ({ userId, addressId }: { userId: string; addressId: string }) =>
      `/internal/users/${encodeURIComponent(userId)}/addresses/${encodeURIComponent(addressId)}`,
    request: z.undefined(),
    response: z.object({ address: internalAddressSchema }),
  }),
  /** Dữ liệu tìm kiếm theo id sản phẩm, hoặc cả danh mục khi không có ids. */
  catalogSearchDocuments: endpoint({
    provider: 'core',
    consumers: ['search'],
    method: 'POST',
    route: '/internal/catalog/search-documents',
    path: () => '/internal/catalog/search-documents',
    request: z.object({ ids: z.array(z.string().min(1).max(100)).max(1000).optional() }),
    response: z.object({ products: z.array(searchProductSchema) }),
  }),
  /** Tên shop theo id người bán. */
  shopsLookup: endpoint({
    provider: 'core',
    consumers: ['chat'],
    method: 'POST',
    route: '/internal/shops/lookup',
    path: () => '/internal/shops/lookup',
    request: z.object({ sellerIds: z.array(id).max(500) }),
    response: z.object({ shops: z.array(z.object({ sellerId: z.string(), shopName: z.string() })) }),
  }),
  /** Tên, ảnh, người bán của các sản phẩm đang bán (chat đính kèm sản phẩm đang hỏi). */
  productsLookup: endpoint({
    provider: 'core',
    consumers: ['chat'],
    method: 'POST',
    route: '/internal/catalog/products/lookup',
    path: () => '/internal/catalog/products/lookup',
    request: z.object({ ids: z.array(id).max(100) }),
    response: z.object({
      products: z.array(z.object({
        id: z.string(), sellerId: z.string(), title: z.string(), slug: z.string().nullable(), image: z.string().nullable(),
      })),
    }),
  }),
} as const;

export type InternalApi = typeof internalApi;
export type InternalEndpointName = keyof InternalApi;

/** Tên các endpoint một service cung cấp (test xác minh provider phải có ca cho từng tên). */
export const endpointsProvidedBy = (provider: string) =>
  (Object.keys(internalApi) as InternalEndpointName[]).filter(name => internalApi[name].provider === provider);
