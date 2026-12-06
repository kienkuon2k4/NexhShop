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
| `services/ordering` | Đặt hàng (saga với kho của core), xử lý đơn, trả hàng, cổng suất flash sale (Redis); database `nextshop_ordering` riêng |
| `services/payment` | Thu tiền chuyển khoản VietQR (payOS hoặc sandbox), webhook ngân hàng có chữ ký, đối soát; database `nextshop_payment` riêng |
| `services/notification` | Thông báo trong ứng dụng (chuông, thời gian thực qua SSE) và email qua Resend cho các mốc của đơn; database `nextshop_notification` riêng |
| `services/search` | Tìm kiếm sản phẩm bằng Meilisearch (có dấu/không dấu, sai chính tả nhẹ, lọc, sắp xếp); index cập nhật theo sự kiện của core |
| `services/media` | Ảnh sản phẩm: presigned URL để trình duyệt tải thẳng lên kho S3, kiểm tra ảnh thật, tạo bản hiển thị và thumbnail WebP |
| `services/core` | Backend modular monolith (Fastify + PostgreSQL + Redis): danh mục và tồn kho, voucher, shop, marketing, đánh giá, kiểm duyệt, hỗ trợ |
| `services/order-worker` | Worker xử lý yêu cầu đặt hàng qua RabbitMQ, lưu SQLite (`schema.sql`) |
| `packages/contracts` | Hợp đồng dùng chung: schema zod của API, hàm tính giá dùng cho cả web và core, domain event |
| `packages/platform` | Hạ tầng dùng chung của các service: Postgres/migration, Redis, lỗi HTTP, xác minh token, API nội bộ, outbox/inbox RabbitMQ |
| `docs/bao-cao` | Báo cáo bài tập lớn |
| `docker-compose.yml` | Hạ tầng dev: PostgreSQL, Redis, RabbitMQ, Meilisearch, SeaweedFS (kho S3) |

## Bắt đầu

Cần Node.js 22.13 trở lên và Docker.

```sh
npm install
cp .env.example .env          # biến cho Docker Compose, các service và worker
npm run infra:up              # Postgres, Redis, RabbitMQ (đợi đến khi healthy)
npm run db:seed               # áp migration, nạp tài khoản (mật khẩu 123456) ở identity; shop, sản phẩm, voucher ở core
npm run dev:services          # identity :4100, core :4000, ordering :4200, search :4300, media :4400, payment :4500, notification :4600, gateway :8080 (log gộp, Ctrl+C tắt hết)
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
docker compose exec ordering node src/scripts/seed-demo.ts
```

Chỉ web mở cổng ra máy (3000); gateway và các service chỉ nằm trong mạng nội bộ của compose.

## Kiến trúc service

```
trình duyệt ──/api/v1/*──▶ web (Next.js) ──▶ gateway :8080 ──┬──▶ identity :4100  (/auth/*, /me, /me/addresses/*, /.well-known/*)
                                                             ├──▶ ordering :4200  (/orders/*, /me/orders/*, /me/checkouts/*,
                                                             │                     /seller/orders/*, /seller/returns/*, /admin/orders)
                                                             ├──▶ search :4300    (/search) ──▶ Meilisearch :7700
                                                             ├──▶ media :4400     (/media/*) ──▶ kho S3 :8333 ◀── trình duyệt PUT ảnh
                                                             └──▶ core :4000      (mọi đường dẫn còn lại)

Sự kiện qua RabbitMQ (exchange nextshop.events, mỗi service một hàng đợi cùng tên):
core     ── shop.approved ─────────────────────────────────────────▶ identity
ordering ── checkout.requested, order.cancelled/shipped/delivered,
            order.return_approved ─────────────────────────────────▶ core (kho)
core     ── stock.reserved, stock.rejected, stock.restocked ───────▶ ordering
core     ── product.changed ───────────────────────────────────────▶ search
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
  (`POST /internal/users/lookup`), ordering lấy địa chỉ nhận hàng khi đặt hàng. Identity tắt thì các thao tác đó
  trả 503, còn danh mục, giỏ hàng vẫn chạy.
- **Sự kiện**: service ghi sự kiện vào bảng `messaging.outbox` trong cùng transaction với thay đổi dữ liệu;
  tiến trình relay đẩy lên RabbitMQ (có xác nhận), RabbitMQ tắt thì sự kiện nằm chờ. Bên nhận ghi id sự kiện vào
  `messaging.inbox` để xử lý đúng một lần; lỗi thì thử lại sau 1 giây, 5 giây, 30 giây, 2 phút rồi chuyển vào hàng đợi
  `<queue>.dlq` (lỗi hạ tầng thì thử lại mãi, xem [Khi một thành phần hỏng](#khi-một-thành-phần-hỏng)). Sự kiện phát khi hàng đợi nhận chưa tồn tại (service nhận chưa chạy lần nào) được giữ lại trong
  outbox và gửi lại sau. Ví dụ: core duyệt shop → `shop.approved` → identity nâng tài khoản lên SELLER (vài giây sau).
- **Tìm kiếm**: core phát `product.changed` (chỉ mang id) khi tạo, sửa, xóa sản phẩm, đổi giá flash sale hay nhãn
  tài trợ. Service search lấy bản mới nhất qua `POST /internal/catalog/search-documents` của core rồi ghi vào
  Meilisearch, nên sự kiện lặp hay đến lệch thứ tự vẫn cho index đúng (search không cần database). Chữ được bỏ dấu
  (đ → d) trước khi index và khi tìm. Thứ tự liên quan: tiêu đề > thương hiệu > ngành hàng > shop > đặc điểm > mô tả >
  từ khóa ý định của ngành hàng (từ điển của bộ xếp hạng cũ trong web); bằng nhau thì sản phẩm tài trợ, rồi đánh giá
  cao đứng trước. Index trống khi khởi động thì search tự nạp lại cả danh mục; dựng lại tay bằng
  `npm run search:reindex` (nạp vào index tạm rồi hoán đổi, tìm kiếm không gián đoạn). Search chỉ trả id; web lấy
  giá, tồn kho từ danh mục. Search tắt thì web tự xếp hạng trên danh mục đã tải.
- **Ảnh sản phẩm** (service media): người bán chọn ảnh → `POST /media/uploads` nhận vé (presigned URL, hạn 10 phút,
  ký kèm kiểu và kích thước file) → trình duyệt PUT file thẳng lên kho S3, không đi qua server →
  `POST /media/uploads/:id/complete`: media đọc nội dung để chắc là ảnh JPEG/PNG/WebP thật (không tin content-type),
  chặn ảnh quá 40 triệu điểm ảnh, xoay theo EXIF rồi bỏ metadata (GPS...), tạo bản hiển thị ≤1200px và thumbnail
  ≤400px dạng WebP. Sản phẩm chỉ lưu URL (`/api/v1/media/files/<id>/display.webp`); core không còn nhận ảnh nhúng
  `data:`. Thẻ sản phẩm, giỏ hàng, danh sách đơn dùng thumbnail. Ảnh được media phát lại qua gateway (cache 1 năm);
  có CDN thì đặt `MEDIA_PUBLIC_URL`. Dev dùng SeaweedFS (bản MinIO cộng đồng không còn image Docker); chạy thật trỏ
  `S3_ENDPOINT` vào S3/MinIO/R2. Trình duyệt cần tới được `S3_PUBLIC_ENDPOINT` (mặc định `http://localhost:8333`).
- **Thanh toán VietQR** (service payment): đơn VietQR được giữ hàng thì ordering phát `payment.requested` (tổng tiền
  mọi shop của lần đặt hàng) → payment tạo yêu cầu thu tiền với nội dung chuyển khoản ngắn `NS<mã>` và mã VietQR
  (payOS: tạo link thanh toán; sandbox: tự sinh chuỗi VietQR chuẩn EMVCo) → người mua quét mã → payOS gọi
  `POST /payments/webhook/payos`: kiểm chữ ký HMAC-SHA256 bằng checksum key (sai thì 400, không ghi gì), ghi giao
  dịch một lần theo mã giao dịch ngân hàng (webhook gửi lại thì bỏ qua), khớp theo mã đơn hoặc `NS<mã>` trong nội
  dung, cộng dồn khi chuyển nhiều lần → đủ tiền thì `payment.succeeded` → ordering chuyển đơn sang chờ shop xác nhận.
  Người mua không tự xác nhận được đơn VietQR (`/me/checkouts/:id/pay` chỉ còn cho thẻ, cổng giả lập). Đối soát mỗi
  30 giây: hỏi lại payOS các yêu cầu còn chờ (lỡ webhook vẫn ghi nhận, webhook đến sau không bị tính hai lần), cho
  hết hạn yêu cầu quá hạn (thêm 2 phút chờ ngân hàng báo chậm) và hủy link. Tiền về không khớp, thiếu, thừa, sau hạn,
  hoặc khi đơn đã hủy (ordering phát `payment.refund_required`) hiện ở **Quản trị → Đối soát thanh toán**.
  Sandbox (mặc định khi dev và trong stack Docker demo; production bị chặn trừ khi `PAYMENT_ALLOW_SANDBOX=true`) có nút "Giả lập chuyển khoản" đi đúng đường webhook có chữ ký.
- **Quyết toán cho shop** (sổ cái trong service payment): `order.delivered` mang số tiền của đơn → ghi + tiền người
  mua trả cho đơn và − phí sàn (tỉ lệ chốt lúc đặt, tính trên tiền hàng); `order.return_approved` → − tiền hoàn và
  + phí sàn của phần hoàn (ngay lập tức). Mỗi khoản ghi một lần theo (loại, mã đơn/mã trả hàng). Doanh thu rút được
  sau `PAYMENT_SETTLEMENT_HOLD_DAYS` ngày (mặc định 7, thời hạn trả hàng). Quản trị viên lập lệnh chi toàn bộ số dư
  rút được của shop (các khoản gắn vào lệnh, mỗi shop một lệnh đang chờ), chuyển khoản ngoài hệ thống rồi ghi mã giao
  dịch, hoặc hủy lệnh để trả lại số dư. Trả hàng sau khi đã chi làm số dư âm, được bù vào doanh thu sau.
- **Thông báo** (service notification): mỗi mốc trong nhật ký đơn, ordering phát `order.status_changed` cùng
  transaction → notification ghi thông báo cho người liên quan (không báo cho chính người vừa thao tác) và email chờ
  gửi cho các mốc quan trọng, cũng trong một transaction, kèm `pg_notify`. Mỗi bản service giữ một kết nối
  `LISTEN` tới Postgres: tín hiệu chỉ phát khi transaction commit, nên chạy nhiều bản không cần Redis và không bao giờ
  đẩy thông báo chưa ghi xong. Web giữ một kết nối **Server-Sent Events** (`GET /notifications/stream`, qua Next →
  gateway → notification): nhịp `: ping` mỗi 10 giây (ngắn hơn timeout 15 giây của gateway), luồng tự đóng trước khi
  token nội bộ hết hạn, EventSource nối lại và gửi `Last-Event-ID` để nhận bù đúng những gì đã lỡ.
  `Cache-Control: no-transform` để Next không nén (nén sẽ gom dữ liệu lại). Email: tiến trình riêng lấy email người
  nhận từ identity lúc gửi, gửi qua Resend với `Idempotency-Key` = id email, lỗi tạm thời thử lại chậm dần (tối đa 8
  lần), không đặt `RESEND_API_KEY` thì ghi `SKIPPED`.
- **Saga đặt hàng** (choreography, không có điều phối viên trung tâm):
  1. `POST /orders/checkout`: ordering lưu lần đặt hàng (`PROCESSING`), phát `checkout.requested`, trả 202 ngay.
  2. Core (kho) trong một transaction: khóa sản phẩm, tính giá, kiểm tra voucher và flash sale, giữ hàng theo từng
     shop (`catalog.reservations`) → `stock.reserved` (giá chốt của từng shop) hoặc `stock.rejected` (hết hàng, giá
     đổi, voucher...; mọi thay đổi được hoàn tác).
  3. Ordering tạo mỗi shop một đơn: COD vào "chờ xác nhận"; VietQR/thẻ vào "chờ thanh toán" kèm hạn
     (`PAYMENT_TIMEOUT_MINUTES`). Client hỏi `GET /me/checkouts/:id` đến khi có kết quả (thường dưới 1 giây).
  4. Thanh toán (VietQR: tiền về qua service payment; thẻ: `POST /me/checkouts/:id/pay`, cổng giả lập) → chờ shop xác nhận. Quá hạn → đơn tự hủy (bước bù trừ),
     `order.cancelled` → kho trả lại hàng.
  5. Về sau: hủy → `order.cancelled` (trả hàng), bàn giao vận chuyển → `order.shipped` (trừ kho), giao xong →
     `order.delivered` (core ghi nhận đã mua để mở đánh giá), duyệt trả hàng → `order.return_approved` → kho nhập
     lại → `stock.restocked` (ghi nhật ký đơn). Trạng thái của `catalog.reservations` chặn trả lại hoặc trừ kho hai lần.

  Core tắt: đơn vẫn được nhận và nằm ở `PROCESSING`, core chạy lại thì xử lý tiếp. Ordering tắt: trang chủ, danh mục,
  giỏ hàng vẫn chạy, chỉ đặt hàng và xem đơn báo 503; sự kiện của kho chờ trong hàng đợi `ordering` đến khi chạy lại.

### Khi một thành phần hỏng

Đã thử trên stack Docker (tắt, `kill -9`, khởi động lại từng thành phần khi đang đặt hàng):

| Thành phần hỏng | Hệ thống làm gì | Khi chạy lại |
|---|---|---|
| ordering | Trang chủ, danh mục, giỏ hàng vẫn chạy; đặt hàng, xem đơn trả 503 | Xử lý tiếp sự kiện đang chờ trong hàng đợi |
| core | Danh mục trả 503; đơn vẫn được nhận, nằm ở `PROCESSING` | Giữ hàng cho đơn đang chờ, đơn hoàn tất |
| identity | Ai đã đăng nhập vẫn thấy trang công khai; thao tác cần đăng nhập trả 503 (không bị đăng xuất) | Như cũ |
| RabbitMQ | Mọi API vẫn chạy; sự kiện nằm trong outbox | Broker tự nối lại, relay đẩy hết sự kiện |
| Postgres | API của service đó trả 503 (không treo, không 500); tiến trình không dừng | Pool tự mở kết nối mới; sự kiện đang xử lý dở được thử lại |
| search / Meilisearch | Ô tìm kiếm và trang kết quả vẫn chạy (web xếp hạng cục bộ); `/search` trả 503 | Sự kiện chờ trong hàng đợi `search` được xử lý tiếp |
| media / kho S3 | Ảnh đã có vẫn hiện nếu trình duyệt đã cache; tải ảnh mới báo 503; mọi chức năng khác chạy | Như cũ |
| payment / payOS | Đặt hàng vẫn chạy; đơn VietQR chờ ở "chờ thanh toán", mã QR chưa hiện (web tự hỏi lại); webhook lỗi thì payOS gửi lại | Tạo mã cho đơn đang chờ; đối soát hỏi lại payOS các khoản lỡ webhook |
| notification | Mọi chức năng chạy, chuông không cập nhật (web tự thử lại); sự kiện chờ trong hàng đợi `notification` | Ghi thông báo còn lỡ, web nối lại và nhận bù |
| Redis | Đăng nhập và kiểm tra phiên trả 503 (phiên vừa dùng còn chạy thêm tối đa 15 giây nhờ cache của gateway); danh mục, đơn đang xử lý vẫn chạy; gateway tạm bỏ giới hạn tần suất; ordering mở cổng suất flash sale (kho vẫn chặn bán vượt) | Client tự nối lại |

- Lỗi do hạ tầng tạm mất (mất kết nối Postgres/Redis, mạng) không tính là một lượt thử của sự kiện: tin thử lại mãi
  (chậm dần, tối đa 30 giây một lần) tới khi được, nên Postgres tắt lâu cũng không đẩy tin vào DLQ.
  Lỗi dữ liệu/nghiệp vụ mới tính lượt và vào DLQ sau 4 lần.
- Tiến trình dừng ngoài ý muốn thì Docker tự chạy lại (`restart: unless-stopped`).
- Xử lý DLQ: `npm run dlq -- <consumer>` liệt kê tin (không lấy ra), `npm run dlq -- <consumer> replay [id]` đưa tin
  về hàng đợi chính sau khi đã sửa nguyên nhân (nhận trùng vẫn an toàn), `npm run dlq -- <consumer> drop <id>` bỏ tin.
  Consumer là `identity`, `core` hoặc `ordering`. Trong Docker:
  `docker compose exec core node /app/packages/platform/src/scripts/dlq.ts core`.

Môi trường đã có dữ liệu trước khi tách service (tài khoản và đơn hàng nằm trong schema `identity`, `ordering` của
database core) chép sang database của từng service một lần, chạy lại an toàn và không xóa gì ở core. Áp migration của
core trước (`npm run db:migrate`): migration 0007 dựng phần hàng đã giữ cho các đơn cũ để hủy/xuất kho chúng được.

```sh
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:from-core -w @nextshop/identity
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:from-core -w @nextshop/ordering
```

## API

Đường dẫn dưới đây tính từ gateway (trình duyệt gọi `/api/v1/...`). Migration là file SQL thuần trong
`services/<service>/migrations/` (`NNNN_ten.sql`), áp theo thứ tự tên và chỉ áp một lần. Không sửa file đã áp;
muốn thay đổi thì thêm file mới. Mỗi service có database riêng; trong core, mỗi module dùng schema PostgreSQL riêng
(`catalog`, `promotions`, `reviews`...) và không truy vấn trực tiếp bảng của module khác; module kho
(`modules/inventory`) gọi hàm của module danh mục, voucher và phí sàn trong cùng transaction.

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

Service ordering:

| Endpoint | Mô tả |
|---|---|
| `POST /orders/checkout` | Đặt hàng (202): kho tính giá, kiểm tra voucher, giữ hàng bất đồng bộ; giỏ nhiều shop tách thành nhiều đơn |
| `GET /me/checkouts/:id` | Kết quả lần đặt hàng: `PROCESSING`, `COMPLETED` (kèm các đơn) hoặc `REJECTED` (kèm lý do) |
| `POST /me/checkouts/:id/pay` | Thanh toán giả lập cho các đơn VietQR/thẻ đang chờ thanh toán |
| `GET /me/orders`, `POST /me/orders/:id/cancel`, `POST /me/orders/:id/returns` | Đơn của người mua, hủy đơn chưa được xác nhận, yêu cầu trả hàng |
| `GET /seller/orders`, `POST /seller/orders/:id/status`, `POST /seller/returns/:id/resolve` | Shop xử lý đơn (đơn chưa thanh toán không hiện) và đổi trả |
| `GET /admin/orders` | Đơn toàn sàn (quản trị viên) |

Service core:

| Endpoint | Mô tả |
|---|---|
| `GET /catalog/products` | Danh mục sản phẩm (kèm số còn bán được) |
| `POST /media/uploads` | Người bán/quản trị viên xin vé tải ảnh: `{ contentType, size }` → `{ uploadId, uploadUrl, headers, expiresAt }` |
| `POST /media/uploads/:id/complete` | Kiểm tra ảnh vừa PUT, tạo bản hiển thị + thumbnail → `{ image: { url, thumbnailUrl, width, height } }` |
| `GET /media/files/:id/display.webp`, `thumb.webp` | Ảnh đã xử lý (công khai) |
| `GET /payments/checkouts/:id`, `.../qr.svg` | Thông tin chuyển khoản VietQR của lần đặt hàng (người mua), ảnh mã QR |
| `POST /payments/webhook/payos` | Webhook payOS (công khai, xác thực bằng chữ ký) |
| `POST /payments/sandbox/checkouts/:id/pay` | Giả lập chuyển khoản (chỉ khi `PAYMENT_PROVIDER=sandbox`) |
| `GET /admin/payments/issues`, `POST /admin/payments/issues/:id/resolve` | Đối soát: khoản cần xử lý, đánh dấu đã xử lý |
| `GET /seller/payouts` | Shop: số dư (chờ, rút được, đang chi, đã chi), các khoản gần đây, lệnh chi |
| `GET /admin/payouts`, `POST /admin/payouts`, `POST /admin/payouts/:id/paid`, `.../cancel` | Số dư các shop, lập lệnh chi, ghi đã chuyển khoản, hủy lệnh |
| `GET /notifications?before=&limit=`, `POST /notifications/read` | Thông báo của tôi và số chưa đọc; đánh dấu đã đọc (theo `ids` hoặc tất cả) |
| `GET /notifications/stream` | Luồng thông báo thời gian thực (SSE; `Last-Event-ID` hoặc `?after=` để nhận bù) |
| `GET /search?q=&category=&minPrice=&maxPrice=&sort=&limit=&offset=` | Tìm sản phẩm (service search): `ids` theo thứ tự liên quan, `total`, số kết quả theo ngành hàng; `sort`: `relevance`, `price_asc`, `price_desc`, `rating` |
| `PUT/DELETE /catalog/products/:id` | Người bán tạo, sửa, xóa sản phẩm của mình; quản trị viên duyệt nội dung và flash sale |
| `GET /catalog/products/:id/versions` | Lịch sử phiên bản và kết quả kiểm duyệt AI (người bán: sản phẩm của mình) |
| `POST /catalog/products/:id/stock`, `PUT /catalog/products/:id/low-stock-threshold` | Nhập kho (theo số chênh lệch), ngưỡng cảnh báo tồn thấp |
| `GET /vouchers` | Voucher đang dùng được |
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
| `GET /health` | Gateway: trạng thái identity, ordering và core (mỗi service còn có `/health` riêng) |

Mật khẩu băm bằng scrypt. Phiên là token ngẫu nhiên trong cookie httpOnly; Redis chỉ lưu hash của token.
Đăng nhập Google + OTP cũng chạy trong identity (xem [Đăng nhập bằng Google](#đăng-nhập-bằng-google-và-mã-otp)), nên tài khoản
Google là tài khoản bình thường.

Đặt hàng: giá lấy từ danh mục (giá flash sale nếu đang chạy), mỗi shop một phí vận chuyển 30.000₫. Voucher toàn sàn
chia giảm giá cho các shop theo tỉ lệ tiền hàng, voucher của shop chỉ giảm cho shop đó (`priceCheckout` trong
`packages/contracts`, giỏ hàng dùng cùng hàm để xem trước). Hàng được giữ khi đặt, trừ khỏi kho khi bàn giao vận chuyển,
trả lại khi hủy (hoặc quá hạn thanh toán) và nhập lại khi shop duyệt trả hàng (xem [saga đặt hàng](#kiến-trúc-service)).
Gửi lại cùng `checkoutId` không tạo đơn trùng.

Gian hàng: người mua nộp hồ sơ mở shop (mỗi người một hồ sơ chờ duyệt, tên shop không trùng). Quản trị viên duyệt thì
core tạo gian hàng và phát sự kiện `shop.approved`; identity nhận sự kiện và nâng tài khoản lên SELLER, vai trò mới
có hiệu lực ở phiên đang mở sau vài giây (gateway nhớ token tối đa 15 giây).
Người bán chỉ đăng được sản phẩm khi đã có gian hàng, và tên shop trên sản phẩm luôn lấy từ gian hàng.

Marketing: flash sale chỉ bật khi quản trị viên duyệt đăng ký của người bán. Giá flash sale tính theo % giảm trên giá
lúc duyệt, mỗi lần đặt hàng trừ số suất; hết suất thì sản phẩm tự về giá thường. Lúc cao điểm, ordering chặn trước
bằng cổng suất trong Redis (script Lua trừ suất nguyên tử, nhận từ `flash_sale.started/ended` của core): đặt vượt suất
bị từ chối ngay (409 `FLASH_SALE_SOLD_OUT`) thay vì vào saga; kho từ chối thì suất được trả lại cổng. Kho vẫn trừ suất
dưới khóa dòng nên không bán vượt kể cả khi Redis lỗi (lúc đó cổng mở). Sửa sản phẩm bằng PUT không đổi được
flash sale hay nhãn tài trợ. Phí sàn do quản trị viên đặt; mỗi đơn chốt tỉ lệ lúc đặt, nên đổi tỉ lệ chỉ áp cho đơn mới.

## Lệnh thường dùng

| Lệnh | Việc làm |
|---|---|
| `npm run dev` | Chạy web ở chế độ dev |
| `npm run dev:services` / `dev:identity` / `dev:core` / `dev:ordering` / `dev:search` / `dev:media` / `dev:payment` / `dev:notification` / `dev:gateway` | Chạy tất cả hoặc riêng từng service |
| `npm run db:migrate` | Áp migration PostgreSQL của identity, core và ordering |
| `npm run db:seed` | Nạp dữ liệu demo của identity, core và ordering (chạy lại không tạo bản trùng) |
| `npm run search:reindex` | Dựng lại index tìm kiếm từ danh mục của core |
| `npm run build` | Build mọi workspace |
| `npm run lint` | ESLint |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy test của mọi workspace (test của các service cần `npm run infra:up`) |
| `npm run dlq -- <consumer> [replay [id] \| drop <id>]` | Xem / xử lý tin trong DLQ của một consumer |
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
Compose truyền vào container core) để dùng `omni-moderation-latest` cho chữ và ảnh.

- **Sản phẩm** (hai bước): bộ lọc từ khóa chạy ngay khi đăng; bị gắn cờ thì nhận HTTP 202 và vào hàng chờ, phiên bản
  đang hiển thị giữ nguyên. Qua được thì đăng luôn (200) thành một phiên bản mới (`catalog.product_versions`), và nếu
  có khóa OpenAI thì core phát `product.review_requested` để kiểm duyệt AI chạy nền ở hàng đợi riêng `core.review`
  (lời gọi AI tới 15 giây không làm chậm saga đặt hàng). AI kiểm cả chữ và ảnh: ảnh tải lên service media được core
  đọc thumbnail qua `MEDIA_URL` và gửi dạng data URL, ảnh URL ngoài phải là HTTPS. AI gắn cờ thì sản phẩm quay về
  phiên bản sạch gần nhất (giữ tồn kho, flash sale) hoặc bị ẩn (sản phẩm mới: không hiện, không tìm thấy, không đặt
  được), nội dung bị gắn cờ vào hàng chờ. AI/media tạm lỗi thì consumer thử lại; AI từ chối kiểm (sai khóa) thì phiên
  bản ghi `ERROR` và giữ nguyên. Lịch sử: `GET /catalog/products/:id/versions`.
- **Đánh giá**: kiểm ngay khi gửi (OpenAI nếu có khóa; không có khóa, khóa hết hạn hoặc OpenAI lỗi thì dùng bộ lọc
  từ khóa), bị gắn cờ thì nhận HTTP 202.

Nội dung chờ duyệt nằm ở **Quản trị → Kiểm duyệt nội dung**; duyệt thì core đăng nội dung với quyền của người gửi
(không qua AI lần nữa).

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
hàng đợi RabbitMQ. Checkout của giao diện đi qua service ordering (`POST /orders/checkout`), không dùng worker này;
service ordering (giai đoạn 2) đã thay vai trò này, worker chỉ còn là bản thử nghiệm cũ.

### Dev server từ thiết bị khác

Để mở dev server từ điện thoại hoặc máy khác trong mạng LAN, khai báo hostname (không kèm cổng)
trong `apps/web/.env.local`:

```dotenv
NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
```
