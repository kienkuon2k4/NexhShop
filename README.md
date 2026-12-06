# NextShop

Sàn thương mại điện tử đa gian hàng (người mua, người bán, quản trị), đang được chuyển dần sang kiến trúc microservices.

[![Architecture diagram of kienkuon2k4/nexhshop](https://gitdiagram.com/kienkuon2k4/nexhshop/diagram.png)](https://gitdiagram.com/kienkuon2k4/nexhshop?utm_source=readme&utm_medium=picture)

## Cấu trúc repo

Monorepo dùng npm workspaces.

| Thư mục | Nội dung |
|---|---|
| `apps/web` | Ứng dụng Next.js 16 (giao diện; mọi dữ liệu lấy qua `/api/v1` → API Gateway) |
| `services/gateway` | API Gateway (Fastify): định tuyến tới các service, đổi cookie phiên lấy token nội bộ, giới hạn tần suất |
| `services/identity` | Tài khoản, phiên đăng nhập, Google + OTP, sổ địa chỉ; ký token nội bộ (JWT ES256); database `nextshop_identity` riêng |
| `services/core` | Backend modular monolith (Fastify + PostgreSQL + Redis): danh mục và tồn kho, voucher, đơn hàng và đổi trả, shop, marketing, đánh giá, kiểm duyệt, hỗ trợ |
| `services/order-worker` | Worker xử lý yêu cầu đặt hàng qua RabbitMQ, lưu SQLite (`schema.sql`) |
| `packages/contracts` | Hợp đồng dùng chung: schema zod của API, hàm tính giá dùng cho cả web và core, domain event |
| `packages/platform` | Hạ tầng dùng chung của các service: Postgres/migration, Redis, lỗi HTTP, xác minh token, API nội bộ, outbox/inbox RabbitMQ |
| `docs/bao-cao` | Báo cáo bài tập lớn |
| `docker-compose.yml` | Hạ tầng dev: PostgreSQL, Redis, RabbitMQ |

## Bắt đầu

Cần Node.js 22.13 trở lên và Docker.

```sh
npm install
cp .env.example .env          # biến cho Docker Compose, các service và worker
npm run infra:up              # Postgres, Redis, RabbitMQ (đợi đến khi healthy)
npm run db:seed               # áp migration, nạp tài khoản (mật khẩu 123456) ở identity; shop, sản phẩm, voucher ở core
npm run dev:services          # identity :4100, core :4000, gateway :8080 (log gộp, Ctrl+C tắt cả ba)
npm run dev                   # web tại http://localhost:3000 (terminal khác)
npm run orders:worker         # (tùy chọn) worker đặt hàng
```

Web chuyển mọi request `/api/v1/*` sang API Gateway (rewrite trong `apps/web/next.config.ts`), nên trình duyệt
chỉ làm việc với một origin và cookie phiên `nextshop_session` (httpOnly) hoạt động không cần CORS.
Xem [Kiến trúc service](#kiến-trúc-service) cho đường đi của một request.

Tài khoản demo: `admin@`, `seller@`, `fashion@` (hoặc `thoitrang@`), `tech@` (hoặc `dientu@`),
`travel@` (hoặc `phukien@`), `customer@` với đuôi `nextshop.vn`.

Biến môi trường của web đặt trong `apps/web/.env.local` (xem các mục bên dưới và `.env.example`).

Các trang của web (`apps/web/src/app`):

| Đường dẫn | Trang |
|---|---|
| `/` (`?q=` từ khóa, `?cat=` ngành hàng) | Trang chủ, tìm kiếm |
| `/san-pham/<slug>` | Chi tiết sản phẩm, đánh giá |
| `/gio-hang` | Giỏ hàng và đặt hàng |
| `/tai-khoan` (`?tab=orders\|addresses\|profile\|settings`) | Đơn mua, sổ địa chỉ, hồ sơ (cần đăng nhập) |
| `/kenh-nguoi-ban` (`?tab=`, `?subtab=`) | Kênh người bán (tài khoản SELLER) |
| `/quan-tri` (`?tab=`) | Cổng quản trị (tài khoản ADMIN) |
| `/xac-minh-google` | Nhập mã OTP khi đăng nhập Google |

Các trang mua sắm nằm trong route group `(shop)`, layout chung giữ danh mục, giỏ hàng và các modal nên chuyển trang
không mất giỏ hàng. Link cũ dạng `/?view=...` được chuyển hướng sang trang mới (`redirects` trong `next.config.ts`).
Giao diện quản lý RabbitMQ: http://localhost:15672 (mặc định `nextshop` / `nextshop`).

Chạy toàn bộ trong container:

```sh
docker compose --profile app up -d --build
docker compose exec identity node src/scripts/seed-demo.ts
docker compose exec core node src/scripts/seed-demo.ts
```

Chỉ web mở cổng ra máy (3000); gateway, identity và core chỉ nằm trong mạng nội bộ của compose.

## Kiến trúc service

```
trình duyệt ──/api/v1/*──▶ web (Next.js) ──▶ gateway :8080 ──┬──▶ identity :4100  (/auth/*, /me, /me/addresses/*, /.well-known/*)
                                                             └──▶ core :4000      (mọi đường dẫn còn lại)
core ──outbox──▶ RabbitMQ (exchange nextshop.events) ──▶ identity (hàng đợi identity)
```

- **Gateway** là cửa vào duy nhất. Request tới core: gateway đổi cookie phiên lấy token nội bộ ngắn hạn
  (`POST /internal/session-token` của identity, nhớ tạm 15 giây), gắn `Authorization: Bearer` và bỏ cookie.
  Request tới identity giữ nguyên cookie. Header `Authorization`, `x-internal-key`, `X-Forwarded-*` do client gửi
  bị bỏ; `/internal/*` luôn trả 404. Service không trả lời thì gateway trả 503 kèm thông báo tiếng Việt.
  Giới hạn tần suất theo IP trong Redis (`RATE_LIMIT_PER_MINUTE`, riêng đăng nhập/đăng ký/OTP
  `AUTH_RATE_LIMIT_PER_MINUTE`). `GET /health` báo trạng thái từng service.
  IP client lấy từ `X-Forwarded-For`; Next.js giữ nguyên header này nếu client tự gửi, nên khi mở web ra internet
  phải đặt reverse proxy ghi đè/nối header trước web. Khóa đăng nhập ở identity còn có trần 20 lần sai theo email
  ở mọi IP, nên IP giả không giúp dò mật khẩu.
- **Token nội bộ**: JWT ES256 do identity ký (`iss nextshop-identity`, `aud nextshop-services`, hạn 60 giây),
  mang id, email, tên, vai trò. Service khác xác minh bằng khóa công khai ở `/.well-known/jwks.json`, không gọi
  identity cho từng request. Khóa ký đặt bằng `JWT_PRIVATE_KEY` hoặc để identity tự tạo và lưu trong database.
- **API nội bộ** (`/internal/*`) cần header `x-internal-key` = `INTERNAL_API_KEY`: core tra tên/email người dùng
  (`POST /internal/users/lookup`) và địa chỉ nhận hàng khi đặt hàng. Identity tắt thì các thao tác đó trả 503,
  còn danh mục, giỏ hàng vẫn chạy.
- **Sự kiện**: service ghi sự kiện vào bảng `messaging.outbox` trong cùng transaction với thay đổi dữ liệu;
  tiến trình relay đẩy lên RabbitMQ (có xác nhận), RabbitMQ tắt thì sự kiện nằm chờ. Bên nhận ghi id sự kiện vào
  `messaging.inbox` để xử lý đúng một lần; lỗi thì thử lại sau 1 giây, 5 giây, 30 giây, 2 phút rồi chuyển vào hàng đợi
  `<queue>.dlq`. Hiện có `shop.approved`: core duyệt shop → identity nâng tài khoản lên SELLER (vài giây sau).

Môi trường đã có dữ liệu trước khi tách identity (tài khoản nằm trong schema `identity` của database core) chép sang
database của identity một lần, chạy lại an toàn và không xóa gì ở core:

```sh
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:from-core -w @nextshop/identity
```

## API

Đường dẫn dưới đây tính từ gateway (trình duyệt gọi `/api/v1/...`). Migration là file SQL thuần trong
`services/<service>/migrations/` (`NNNN_ten.sql`), áp theo thứ tự tên và chỉ áp một lần. Không sửa file đã áp;
muốn thay đổi thì thêm file mới. Mỗi service có database riêng; trong core, mỗi module dùng schema PostgreSQL riêng
(`catalog`, `promotions`, `ordering`...) và không truy vấn trực tiếp bảng của module khác; module đơn hàng
gọi hàm của module danh mục và voucher trong cùng transaction.

Service identity:

| Endpoint | Mô tả |
|---|---|
| `POST /auth/register` | Tạo tài khoản người mua và đăng nhập (mật khẩu tối thiểu 8 ký tự) |
| `POST /auth/login` | Đăng nhập; khóa 15 phút sau 5 lần sai từ một IP hoặc 20 lần sai từ mọi IP |
| `POST /auth/logout` | Hủy phiên phía server |
| `GET /auth/me` | Người dùng hiện tại |
| `GET /auth/google/start`, `/callback`, `/challenge`, `POST /auth/google/verify` | Đăng nhập Google + OTP qua email |
| `PATCH /me` | Sửa tên, số điện thoại |
| `GET/POST /me/addresses`, `PUT/DELETE /me/addresses/:id`, `POST /me/addresses/:id/default` | Sổ địa chỉ |

Service core:

| Endpoint | Mô tả |
|---|---|
| `GET /catalog/products` | Danh mục sản phẩm (kèm số còn bán được) |
| `PUT/DELETE /catalog/products/:id` | Người bán tạo, sửa, xóa sản phẩm của mình; quản trị viên duyệt nội dung và flash sale |
| `POST /catalog/products/:id/stock`, `PUT /catalog/products/:id/low-stock-threshold` | Nhập kho (theo số chênh lệch), ngưỡng cảnh báo tồn thấp |
| `GET /vouchers` | Voucher đang dùng được |
| `POST /orders/checkout` | Đặt hàng: server tính giá, kiểm tra voucher, giữ hàng; giỏ nhiều shop tách thành nhiều đơn |
| `GET /me/orders`, `POST /me/orders/:id/cancel`, `POST /me/orders/:id/returns` | Đơn của người mua, hủy đơn đang chờ, yêu cầu trả hàng |
| `GET /seller/orders`, `POST /seller/orders/:id/status`, `POST /seller/returns/:id/resolve` | Shop xử lý đơn và đổi trả |
| `GET /admin/orders` | Đơn toàn sàn (quản trị viên) |
| `GET /me/shop`, `GET /me/shop-applications`, `POST /shop-applications` | Gian hàng của mình, hồ sơ mở shop của người mua |
| `GET /admin/shop-applications`, `POST /admin/shop-applications/:id/approve`, `POST /admin/shop-applications/:id/reject` | Duyệt hoặc từ chối hồ sơ mở shop |
| `GET /admin/shops` | Danh sách gian hàng đang hoạt động kèm chủ shop |
| `GET/POST /seller/vouchers`, `POST /seller/vouchers/:code/status` | Voucher của shop: tạo, tạm dừng, mở lại |
| `GET/POST /seller/flash-sales` | Người bán đăng ký flash sale (% giảm, số suất cam kết) |
| `GET /admin/flash-sales`, `POST /admin/flash-sales/:id/approve`, `.../reject`, `.../end` | Duyệt, từ chối, dừng flash sale |
| `GET /seller/boosts`, `PUT /seller/boosts/:productId`, `GET /admin/boosts` | Đẩy top (gắn nhãn tài trợ cho sản phẩm) |
| `GET /finance/commission`, `PUT /admin/finance/commission` | Tỉ lệ phí sàn |
| `GET /reviews/summary`, `GET/POST /catalog/products/:id/reviews` | Đánh giá (chỉ người đã nhận hàng, mỗi người một lần) |
| `GET /admin/moderation`, `POST /admin/moderation/:id/approve`, `.../reject`, `GET /seller/moderation` | Hàng đợi kiểm duyệt nội dung |
| `GET /support/conversation`, `POST /support/messages`, `/support/agent`, `/support/bot` | Chat hỗ trợ của người dùng (chỉ hội thoại của mình) |
| `GET /admin/support/conversations`, `POST .../:userId/messages`, `POST .../:userId/read` | Quản trị viên trả lời chat hỗ trợ |
| `GET /health` | Gateway: trạng thái identity và core (mỗi service còn có `/health` riêng: Postgres, Redis) |

Mật khẩu băm bằng scrypt. Phiên là token ngẫu nhiên trong cookie httpOnly; Redis chỉ lưu hash của token.
Đăng nhập Google + OTP cũng chạy trong identity (xem [Đăng nhập bằng Google](#đăng-nhập-bằng-google-và-mã-otp)), nên tài khoản
Google là tài khoản bình thường.

Đặt hàng: giá lấy từ danh mục (giá flash sale nếu đang chạy), mỗi shop một phí vận chuyển 30.000₫. Voucher toàn sàn
chia giảm giá cho các shop theo tỉ lệ tiền hàng, voucher của shop chỉ giảm cho shop đó (`priceCheckout` trong
`packages/contracts`, giỏ hàng dùng cùng hàm để xem trước). Hàng được giữ khi đặt, trừ khỏi kho khi bàn giao vận chuyển,
trả lại khi hủy và nhập lại khi shop duyệt trả hàng. Gửi lại cùng `checkoutId` không tạo đơn trùng.

Gian hàng: người mua nộp hồ sơ mở shop (mỗi người một hồ sơ chờ duyệt, tên shop không trùng). Quản trị viên duyệt thì
core tạo gian hàng và phát sự kiện `shop.approved`; identity nhận sự kiện và nâng tài khoản lên SELLER, vai trò mới
có hiệu lực ở phiên đang mở sau vài giây (gateway nhớ token tối đa 15 giây).
Người bán chỉ đăng được sản phẩm khi đã có gian hàng, và tên shop trên sản phẩm luôn lấy từ gian hàng.

Marketing: flash sale chỉ bật khi quản trị viên duyệt đăng ký của người bán. Giá flash sale tính theo % giảm trên giá
lúc duyệt, mỗi lần đặt hàng trừ số suất; hết suất thì sản phẩm tự về giá thường. Sửa sản phẩm bằng PUT không đổi được
flash sale hay nhãn tài trợ. Phí sàn do quản trị viên đặt; mỗi đơn chốt tỉ lệ lúc đặt, nên đổi tỉ lệ chỉ áp cho đơn mới.

## Lệnh thường dùng

| Lệnh | Việc làm |
|---|---|
| `npm run dev` | Chạy web ở chế độ dev |
| `npm run dev:services` | Chạy identity, core, gateway cùng lúc, tự khởi động lại khi sửa code |
| `npm run dev:identity` / `dev:core` / `dev:gateway` | Chạy riêng từng service |
| `npm run db:migrate` | Áp migration PostgreSQL của identity và core |
| `npm run db:seed` | Nạp dữ liệu demo của identity và core (chạy lại không tạo bản trùng) |
| `npm run build` | Build mọi workspace |
| `npm run lint` | ESLint |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy test của mọi workspace (test của các service cần `npm run infra:up`) |
| `npm run infra:up` / `infra:down` | Bật / tắt hạ tầng Docker |
| `npm run infra:reset` | Tắt hạ tầng và xóa dữ liệu (volume) |

CI (`.github/workflows/ci.yml`) chạy lint, typecheck, test, build, rồi build image Docker và smoke test.

## Cấu hình tính năng

### Đăng nhập bằng Google và mã OTP

1. Tạo OAuth client loại **Web application** và thêm
   `http://localhost:3000/api/v1/auth/google/callback` vào **Authorized redirect URIs**.
   Nếu màn hình đồng ý đang ở chế độ thử nghiệm, thêm tài khoản Google dùng để thử vào danh sách người dùng thử nghiệm.
   [Hướng dẫn cấu hình Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)
2. Xác minh tên miền gửi email trên Resend, sau đó tạo API key có quyền gửi.
   [Tài liệu gửi email của Resend](https://resend.com/docs/api-reference/emails/send-email)
3. Điền các giá trị sau vào `.env` ở thư mục gốc (identity đọc khi chạy `npm run dev:services`, Docker Compose
   truyền vào container identity), rồi khởi động lại identity.

   ```dotenv
   GOOGLE_AUTH_ORIGIN=http://localhost:3000
   GOOGLE_CLIENT_ID=your-google-client-id
   GOOGLE_CLIENT_SECRET=your-google-client-secret
   RESEND_API_KEY=your-resend-api-key
   OTP_FROM_EMAIL=NextShop <otp@your-verified-domain.example>
   ```

Mở trang bằng đúng địa chỉ trong `GOOGLE_AUTH_ORIGIN`. Chọn **Đăng nhập → Tiếp tục với Google**,
sau đó nhập mã 6 số gửi đến email của tài khoản Google. Mã dùng một lần, hết hạn sau 5 phút,
và bị vô hiệu hóa sau 5 lần nhập sai.

Luồng chạy hoàn toàn trong identity (`/auth/google/start`, `/callback`, `/challenge`, `/verify`): state OAuth
(kèm PKCE) và mã OTP lưu dạng băm trong Redis, gắn với cookie httpOnly, nên email và mã không bao giờ đi qua
URL. Gửi lại mã phải chờ 60 giây. Email Google đã xác minh trùng với tài khoản có sẵn thì đăng nhập vào đúng
tài khoản đó; chưa có thì tạo tài khoản người mua (không có mật khẩu). Sau khi xác minh, phiên là cookie phiên
bình thường của identity, nên tài khoản Google đặt hàng, lưu địa chỉ và mở shop như mọi tài khoản khác.

Khi chưa cấu hình `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` và không chạy production, nút Google đăng nhập
vào một tài khoản demo cố định (`khachhang.google@gmail.com`); chưa cấu hình `RESEND_API_KEY` thì mã OTP hiện
ngay trên trang xác minh. Production thiếu cấu hình thì nút Google báo chưa cấu hình. Khi triển khai qua HTTPS,
đặt `GOOGLE_AUTH_ORIGIN` thành origin công khai và đăng ký URI callback tương ứng trong Google.

### Kiểm duyệt nội dung

Core kiểm duyệt sản phẩm người bán đăng/sửa và đánh giá của người mua ngay trên server, nên không thể bỏ qua
từ trình duyệt. Đặt `OPENAI_API_KEY` trong `.env` ở thư mục gốc (core đọc khi chạy `npm run dev:services`, Docker
Compose truyền vào container core) để dùng `omni-moderation-latest` cho chữ và ảnh (JPEG, PNG, WebP, GIF;
ảnh qua URL phải là HTTPS). Không có khóa, khóa hết hạn hoặc OpenAI lỗi thì core dùng bộ lọc từ khóa nội bộ.

Nội dung bị gắn cờ nhận HTTP 202 và vào **Quản trị → Kiểm duyệt nội dung**. Khi sửa sản phẩm, phiên bản đang
hiển thị được giữ nguyên trong lúc chờ duyệt; duyệt thì core đăng nội dung với quyền của người gửi.

Đánh giá chỉ nhận từ người mua có đơn đã giao chứa sản phẩm đó. Các chính sách riêng của sàn như danh mục hàng cấm
cần quy tắc bổ sung.

### Worker đặt hàng

Worker dùng `RABBITMQ_URL` (mặc định `amqp://localhost`) và lưu dữ liệu trong
`NEXTSHOP_DB_PATH` (mặc định `.nextshop.sqlite` trong thư mục chạy lệnh).
Với broker từ `docker-compose.yml`, đặt `RABBITMQ_URL=amqp://nextshop:nextshop@localhost:5672`.

```sh
npm run orders:worker
npm test -w @nextshop/order-worker
npm run seed:demo -w @nextshop/order-worker   # nạp dữ liệu demo vào SQLite
```

Worker đọc yêu cầu đã lưu từ `OrderStore.enqueue()` và gửi mã yêu cầu vào
hàng đợi RabbitMQ. Checkout của giao diện đi qua core (`POST /orders/checkout`), không dùng worker này;
worker sẽ được dùng lại khi tách order service ở giai đoạn 2.

### Dev server từ thiết bị khác

Để mở dev server từ điện thoại hoặc máy khác trong mạng LAN, khai báo hostname (không kèm cổng)
trong `apps/web/.env.local`:

```dotenv
NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
```
