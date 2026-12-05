# NextShop

Sàn thương mại điện tử đa gian hàng (người mua, người bán, quản trị), đang được chuyển dần sang kiến trúc microservices.

[![Architecture diagram of kienkuon2k4/nexhshop](https://gitdiagram.com/kienkuon2k4/nexhshop/diagram.png)](https://gitdiagram.com/kienkuon2k4/nexhshop?utm_source=readme&utm_medium=picture)

## Cấu trúc repo

Monorepo dùng npm workspaces.

| Thư mục | Nội dung |
|---|---|
| `apps/web` | Ứng dụng Next.js 16 (giao diện và các API route cũ) |
| `services/core` | Backend modular monolith (Fastify + PostgreSQL + Redis). Hiện có module identity: tài khoản, phiên, sổ địa chỉ |
| `services/order-worker` | Worker xử lý yêu cầu đặt hàng qua RabbitMQ, lưu SQLite (`schema.sql`) |
| `packages/contracts` | Hợp đồng dùng chung: schema zod cho lệnh, domain event và tên hàng đợi |
| `docs/bao-cao` | Báo cáo bài tập lớn |
| `docker-compose.yml` | Hạ tầng dev: PostgreSQL, Redis, RabbitMQ |

## Bắt đầu

Cần Node.js 22.13 trở lên và Docker.

```sh
npm install
cp .env.example .env          # biến cho Docker Compose, core và worker
npm run infra:up              # Postgres, Redis, RabbitMQ (đợi đến khi healthy)
npm run db:seed               # áp migration và nạp tài khoản demo (mật khẩu 123456)
npm run dev:core              # core API tại http://localhost:4000
npm run dev                   # web tại http://localhost:3000 (terminal khác)
npm run orders:worker         # (tùy chọn) worker đặt hàng
```

Web chuyển mọi request `/api/v1/*` sang core (rewrite trong `apps/web/next.config.ts`), nên trình duyệt
chỉ làm việc với một origin và cookie phiên `nextshop_session` (httpOnly) hoạt động không cần CORS.

Tài khoản demo: `admin@`, `seller@`, `fashion@` (hoặc `thoitrang@`), `tech@` (hoặc `dientu@`),
`travel@` (hoặc `phukien@`), `customer@` với đuôi `nextshop.vn`.

Biến môi trường của web đặt trong `apps/web/.env.local` (xem các mục bên dưới và `.env.example`).
Giao diện quản lý RabbitMQ: http://localhost:15672 (mặc định `nextshop` / `nextshop`).

Chạy toàn bộ trong container:

```sh
docker compose --profile app up -d --build
docker compose exec core node src/scripts/seed-demo.ts
```

## Core API

Migration là file SQL thuần trong `services/core/migrations/` (`NNNN_ten.sql`), áp theo thứ tự tên và
chỉ áp một lần. Không sửa file đã áp; muốn thay đổi thì thêm file mới. Mỗi module dùng schema PostgreSQL riêng
(`identity.*`) và không truy vấn trực tiếp bảng của module khác.

| Endpoint | Mô tả |
|---|---|
| `POST /auth/register` | Tạo tài khoản người mua và đăng nhập (mật khẩu tối thiểu 8 ký tự) |
| `POST /auth/login` | Đăng nhập; khóa 15 phút sau 5 lần sai |
| `POST /auth/logout` | Hủy phiên phía server |
| `GET /auth/me` | Người dùng hiện tại |
| `PATCH /me` | Sửa tên, số điện thoại |
| `GET/POST /me/addresses`, `PUT/DELETE /me/addresses/:id`, `POST /me/addresses/:id/default` | Sổ địa chỉ |
| `GET /health` | Trạng thái Postgres và Redis |

Mật khẩu băm bằng scrypt. Phiên là token ngẫu nhiên trong cookie httpOnly; Redis chỉ lưu hash của token.
Đăng nhập Google + OTP vẫn chạy trong Next.js như trước, chưa chuyển sang core.

## Lệnh thường dùng

| Lệnh | Việc làm |
|---|---|
| `npm run dev` | Chạy web ở chế độ dev |
| `npm run dev:core` | Chạy core API, tự khởi động lại khi sửa code |
| `npm run db:migrate` | Áp migration PostgreSQL của core |
| `npm run db:seed` | Nạp tài khoản demo (chạy lại không tạo bản trùng) |
| `npm run build` | Build mọi workspace |
| `npm run lint` | ESLint |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy test của mọi workspace (test của core cần `npm run infra:up`) |
| `npm run infra:up` / `infra:down` | Bật / tắt hạ tầng Docker |
| `npm run infra:reset` | Tắt hạ tầng và xóa dữ liệu (volume) |

CI (`.github/workflows/ci.yml`) chạy lint, typecheck, test, build, rồi build image Docker và smoke test.

## Cấu hình tính năng

### Đăng nhập bằng Google và mã OTP

1. Tạo OAuth client loại **Web application** và thêm
   `http://localhost:3000/api/auth/google` vào **Authorized redirect URIs**.
   Nếu màn hình đồng ý đang ở chế độ thử nghiệm, thêm tài khoản Google dùng để thử vào danh sách người dùng thử nghiệm.
   [Hướng dẫn cấu hình Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)
2. Xác minh tên miền gửi email trên Resend, sau đó tạo API key có quyền gửi.
   [Tài liệu gửi email của Resend](https://resend.com/docs/api-reference/emails/send-email)
3. Điền các giá trị sau vào `apps/web/.env.local`, rồi khởi động lại Next.js.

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

Phiên Google và mã OTP lưu trong bộ nhớ của một tiến trình Next.js. Khởi động lại máy chủ sẽ
kết thúc các phiên và mã đang chờ. Khi chạy nhiều tiến trình hoặc dùng serverless, cần kho lưu
trữ dùng chung. Khi triển khai qua HTTPS, đặt `GOOGLE_AUTH_ORIGIN` thành origin công khai và
đăng ký URI callback tương ứng trong Google.

### Kiểm duyệt nội dung

Thêm `OPENAI_API_KEY` vào `apps/web/.env.local` và khởi động lại Next.js. API phía máy
chủ dùng `omni-moderation-latest` để kiểm tra tên, mô tả, ảnh sản phẩm và đánh
giá. Ảnh tải lên hỗ trợ JPEG, PNG, WebP và GIF. Với ảnh qua URL, dùng liên kết
HTTPS mà dịch vụ kiểm duyệt có thể truy cập.

Nội dung được AI gắn cờ xuất hiện trong **Quản trị → Kiểm duyệt nội dung**.
Khi sửa sản phẩm, phiên bản đang hiển thị tiếp tục được dùng trong lúc chờ
duyệt. Khi thiếu khóa hoặc dịch vụ lỗi, biểu mẫu giữ nội dung để gửi lại.

Ở bản demo, danh mục đã đăng và lịch sử duyệt lưu trong trình duyệt. Dùng
cùng một hồ sơ trình duyệt để gửi nội dung rồi đăng nhập tài khoản quản trị
để duyệt. Triển khai nhiều thiết bị cần cơ sở dữ liệu và phân quyền phía máy
chủ. Các chính sách riêng của sàn như danh mục hàng cấm cần quy tắc bổ sung.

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
hàng đợi RabbitMQ. Giao diện checkout hiện vẫn dùng luồng cũ.

### Dev server từ thiết bị khác

Để mở dev server từ điện thoại hoặc máy khác trong mạng LAN, khai báo hostname (không kèm cổng)
trong `apps/web/.env.local`:

```dotenv
NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
```
