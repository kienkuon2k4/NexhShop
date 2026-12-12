# NextShop

Sàn thương mại điện tử đa gian hàng (người mua, người bán, quản trị), đang được chuyển dần sang kiến trúc microservices.

[![Architecture diagram of kienkuon2k4/nexhshop](https://gitdiagram.com/kienkuon2k4/nexhshop/diagram.png)](https://gitdiagram.com/kienkuon2k4/nexhshop?utm_source=readme&utm_medium=picture)

## Chức năng

**Người mua**
- Tìm kiếm có dấu/không dấu, chịu sai chính tả nhẹ; lọc theo ngành hàng, khoảng giá, số sao, còn hàng, gian hàng chính
  hãng; sắp xếp, phân trang. Flash sale có suất giới hạn.
- Trang sản phẩm (phân loại có tồn kho riêng, gợi ý mua kèm), trang gian hàng, danh sách yêu thích.
- Giỏ hàng đồng bộ theo tài khoản; đặt hàng nhiều shop một lần, áp mã giảm giá; thanh toán COD, VietQR (payOS hoặc
  sandbox) hoặc thẻ giả lập.
- Sổ địa chỉ theo danh mục hành chính mới: 34 tỉnh/thành, 3.321 phường/xã (Cục Thống kê).
- Theo dõi đơn và hành trình vận đơn, xác nhận đã nhận hàng; hủy đơn, trả hàng; tự hoàn tiền khi đơn đã trả trước
  bị hủy hoặc trả lại.
- Đánh giá kèm ảnh sau khi nhận hàng (mỗi sản phẩm một lần).
- Chat với shop từ trang sản phẩm, gian hàng hoặc đơn mua; chat với ban quản trị.
- Đăng nhập email/mật khẩu hoặc Google có mã OTP; quên mật khẩu, đổi email; thông báo trong ứng dụng và email theo
  từng mốc của đơn; đăng ký nhận tin.

**Người bán** (`/kenh-nguoi-ban`)
- Đăng ký mở gian hàng (quản trị viên duyệt); đăng, sửa sản phẩm và ảnh, tồn kho từng phân loại, cảnh báo sắp hết hàng;
  nội dung qua kiểm duyệt.
- Xử lý đơn: xác nhận, bàn giao kèm đơn vị vận chuyển và mã vận đơn, cập nhật hành trình (hoặc NextShip giả lập tự
  chạy); duyệt yêu cầu trả hàng; doanh thu và quyết toán.
- Trả lời đánh giá, chat với người mua; đẩy top sản phẩm, đăng ký flash sale, mã giảm giá của shop; sửa trang giới
  thiệu gian hàng.

**Quản trị viên** (`/quan-tri`)
- Duyệt hồ sơ mở shop, quản lý gian hàng, xem doanh số; hàng chờ kiểm duyệt sản phẩm và đánh giá (OpenAI hoặc bộ lọc
  từ khóa); duyệt flash sale; theo dõi thanh toán, hoàn tiền bằng tay khi không tự hoàn được; trả lời chat hỗ trợ.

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
| `services/chat` | Chat hỗ trợ giữa người dùng và ban quản trị (tách từ core), chat giữa người mua và shop, tin mới đến thời gian thực qua SSE; database `nextshop_chat` riêng |
| `services/search` | Tìm kiếm sản phẩm bằng Meilisearch (có dấu/không dấu, sai chính tả nhẹ, lọc, sắp xếp); index cập nhật theo sự kiện của core |
| `services/media` | Ảnh sản phẩm: presigned URL để trình duyệt tải thẳng lên kho S3, kiểm tra ảnh thật, tạo bản hiển thị và thumbnail WebP |
| `services/core` | Backend modular monolith (Fastify + PostgreSQL + Redis): danh mục và tồn kho, voucher, shop, marketing, đánh giá, kiểm duyệt |
| `packages/contracts` | Hợp đồng dùng chung: schema zod của API, hàm tính giá dùng cho cả web và core, domain event |
| `packages/platform` | Hạ tầng dùng chung của các service: Postgres/migration, Redis, lỗi HTTP, xác minh token, API nội bộ, outbox/inbox RabbitMQ |
| `docs/bao-cao` | Báo cáo bài tập lớn (bản Word) |
| `docker-compose.yml` | Hạ tầng dev: PostgreSQL, Redis, RabbitMQ, Meilisearch, SeaweedFS (kho S3) |

Mọi service sắp `src/` theo cùng một khuôn (thư mục không cần thì không có):

| Trong `services/<tên>/` | Nội dung |
|---|---|
| `src/server.ts` | Khởi động tiến trình: tracing, migration, kết nối, relay/consumer, tắt êm |
| `src/app.ts`, `src/config.ts` | Ghép Fastify app từ các phần bên dưới; đọc và kiểm biến môi trường |
| `src/http/` | Route Fastify: API công khai, `/internal/*` cho service khác, webhook |
| `src/domain/` | Nghiệp vụ: saga thanh toán, đối soát, mẫu thông báo, cổng suất flash sale, xử lý ảnh... |
| `src/data/` | Postgres (`db.ts` áp migration, `repository.ts`) và kho trên Redis (phiên đăng nhập) |
| `src/events/` | Xử lý sự kiện RabbitMQ nhận từ service khác |
| `src/clients/` | Gọi service khác (identity, core) hoặc dịch vụ ngoài (payOS, S3, Meilisearch) |
| `src/scripts/` | Lệnh chạy tay: migrate, seed, import dữ liệu |
| `migrations/`, `test/` | File SQL đánh số; test chạy với Postgres/Redis/RabbitMQ thật |

Core lớn hơn nên chia nghiệp vụ theo miền trong `src/modules/<miền>/` (`routes.ts`, `repository.ts`), phần còn lại
theo khuôn trên.

## Bắt đầu

Cần Node.js 22.13 trở lên và Docker.

```sh
npm install
cp .env.example .env          # biến cho Docker Compose, các service và worker
npm run infra:up              # Postgres, Redis, RabbitMQ (đợi đến khi healthy)
npm run db:seed               # áp migration, nạp tài khoản (mật khẩu 123456) ở identity; shop, sản phẩm, voucher ở core
npm run dev:services          # identity :4100, core :4000, ordering :4200, search :4300, media :4400, payment :4500, notification :4600, chat :4700, gateway :8080 (log gộp, Ctrl+C tắt hết)
npm run dev                   # web tại http://localhost:3000 (terminal khác)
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
| `/` (`?q=` từ khóa, `?cat=` ngành hàng hoặc `flash` cho sản phẩm đang flash sale, `?min=`/`?max=` khoảng giá, `?rating=` số sao tối thiểu, `?stock=1` còn hàng, `?mall=1` chính hãng, `?sort=`, `?page=`) | Trang chủ, tìm kiếm; trang đang lọc không cho Google lập chỉ mục |
| `/san-pham/<slug>` | Chi tiết sản phẩm, đánh giá |
| `/gian-hang/<mã người bán>` | Gian hàng: giới thiệu, số liệu, mã giảm giá, sản phẩm của shop |
| `/gio-hang` | Giỏ hàng và đặt hàng |
| `/tai-khoan` (`?tab=orders\|chats\|wishlist\|addresses\|profile`) | Đơn mua, tin nhắn với shop, yêu thích, sổ địa chỉ, hồ sơ (cần đăng nhập) |
| `/dat-hang/[mã]` | Kết quả một lần đặt hàng, mã QR thanh toán |
| `/tro-giup`, `/tro-giup/[chủ đề]` | Trung tâm trợ giúp (nội dung: `src/components/help/topics.tsx`) |
| `/kenh-nguoi-ban` (`?tab=`, `?subtab=`) | Kênh người bán (tài khoản SELLER) |
| `/quan-tri` (`?tab=`) | Cổng quản trị (tài khoản ADMIN) |
| `/xac-minh-google` | Nhập mã OTP khi đăng nhập Google |
| `/quen-mat-khau` | Nhận link đặt lại mật khẩu qua email |
| `/dat-lai-mat-khau#token=...` | Đặt mật khẩu mới từ link trong email |
| `/nhan-tin#confirm=...`, `/nhan-tin#unsubscribe=...` | Xác nhận / hủy đăng ký nhận tin từ link trong email |
| `/xac-nhan-email` | Xác nhận đổi email từ link gửi tới email mới |
| `/robots.txt`, `/sitemap.xml` | Cho công cụ tìm kiếm; địa chỉ lấy từ `WEB_URL` |

Các trang mua sắm nằm trong route group `(shop)/(cua-hang)`, dùng chung header và footer. Trang chủ, danh sách và trang
sản phẩm do server dựng: server của web gọi thẳng gateway qua biến `API_GATEWAY_URL`. `src/proxy.ts` hỏi trước để sản phẩm
không tồn tại trả mã 404 thật. Giỏ hàng của khách nằm trong `localStorage` (chỉ id, phân loại và số lượng; giá luôn lấy từ
danh mục mới nhất); đăng nhập thì gộp vào giỏ của tài khoản và đồng bộ giữa các thiết bị.
Link cũ dạng `/?view=...` được chuyển hướng sang trang mới (`redirects` trong `next.config.ts`).
Giao diện quản lý RabbitMQ: http://localhost:15672 (mặc định `nextshop` / `nextshop`).

Chạy toàn bộ trong container:

```sh
docker compose --profile app up -d --build
docker compose exec identity node src/scripts/seed-demo.ts
docker compose exec core node src/scripts/seed-demo.ts
docker compose exec ordering node src/scripts/seed-demo.ts
docker compose exec chat node src/scripts/seed-demo.ts
```

Ngoài hạ tầng (Postgres, Redis...), chỉ web (3000) và hộp thư thử Mailpit (http://localhost:8025) mở cổng ra máy; gateway và các service chỉ nằm trong mạng nội bộ của compose.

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

- **Tồn kho theo phân loại** (bảng `catalog.variant_stock` của core): sản phẩm có size, màu... thì giữ hàng, hủy, xuất kho
  và nhập lại hàng trả đều tính theo phân loại; tồn kho của sản phẩm là tổng các phân loại đang bán. Phân loại bị bỏ vẫn
  giữ dòng kho cho đơn chưa giao. Suất flash sale vẫn tính chung cho cả sản phẩm.
- **Gateway** là cửa vào duy nhất. Request tới core: gateway đổi cookie phiên lấy token nội bộ ngắn hạn
  (`POST /internal/session-token` của identity, nhớ tạm 15 giây), gắn `Authorization: Bearer` và bỏ cookie.
  Request tới identity giữ nguyên cookie. Header `Authorization`, `x-internal-key`, `X-Forwarded-*` do client gửi
  bị bỏ; `/internal/*` luôn trả 404. Service không trả lời thì gateway trả 503 kèm thông báo tiếng Việt.
  Giới hạn tần suất theo IP trong Redis (`RATE_LIMIT_PER_MINUTE`, riêng đăng nhập/đăng ký/OTP/quên,
  đặt lại và đổi mật khẩu `AUTH_RATE_LIMIT_PER_MINUTE`). `GET /health` báo trạng thái từng service.
  IP client lấy từ `X-Forwarded-For`; Next.js giữ nguyên header này nếu client tự gửi, nên khi mở web ra internet
  phải đặt reverse proxy ghi đè/nối header trước web. Khóa đăng nhập ở identity còn có trần 20 lần sai theo email
  ở mọi IP, nên IP giả không giúp dò mật khẩu.
- **Token nội bộ**: JWT ES256 do identity ký (`iss nextshop-identity`, `aud nextshop-services`, hạn 60 giây),
  mang id, email, tên, vai trò. Service khác xác minh bằng khóa công khai ở `/.well-known/jwks.json`, không gọi
  identity cho từng request. Khóa ký đặt bằng `JWT_PRIVATE_KEY` hoặc để identity tự tạo và lưu trong database.
- **API nội bộ** (`/internal/*`) cần header `x-internal-key` = `INTERNAL_API_KEY`: core tra tên/email người dùng
  (`POST /internal/users/lookup`), ordering lấy địa chỉ nhận hàng khi đặt hàng. Identity tắt thì các thao tác đó
  trả 503, còn danh mục, giỏ hàng vẫn chạy.
- **Hợp đồng API nội bộ** (`internalApi` trong `packages/contracts/src/internal-api.ts`): mỗi endpoint khai báo
  một lần (provider, các service gọi, đường dẫn, schema body và phản hồi). Bên gọi dùng `callInternal`: body kiểm
  trước khi gửi, phản hồi kiểm theo hợp đồng và chỉ giữ trường đã khai báo; sai hợp đồng thì 502
  `CONTRACT_MISMATCH`, chi tiết ghi log. Bên cung cấp có `test/contract.test.ts` (identity, core) chạy từng
  endpoint thật và kiểm phản hồi theo schema; endpoint mới chưa có ca xác minh thì test đỏ. Provider thêm trường
  thoải mái; đổi tên, xóa hay đổi kiểu một trường đang dùng thì CI chặn trước khi lên môi trường thật.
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
- **Ảnh sản phẩm và ảnh đánh giá** (service media): người bán (hoặc người mua viết đánh giá) chọn ảnh → `POST /media/uploads` nhận vé (presigned URL, hạn 10 phút,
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
  Yêu cầu trả hàng được duyệt (mọi cách thanh toán), đơn đã thanh toán (VietQR, thẻ) bị hủy, hoặc đơn bị hủy trước khi mã QR của cả lần đặt hàng được trả: ordering phát
  `order.refund_required` → payment ghi khoản cần hoàn và tự hoàn → `payment.order_refunded` → ordering ghi vào đơn,
  người mua nhận thông báo.
  Sandbox (mặc định khi dev và trong stack Docker demo; production bị chặn trừ khi `PAYMENT_ALLOW_SANDBOX=true`) có nút "Giả lập chuyển khoản" đi đúng đường webhook có chữ ký.
- **Tự hoàn tiền** (service payment, quét mỗi 3 giây): VietQR hoàn về tài khoản đã chuyển khoản (lấy từ webhook);
  không rõ tài khoản đó, hoặc đơn COD, thì hoàn về tài khoản người mua lưu ở Hồ sơ, chưa lưu thì phát
  `payment.refund_account_needed` để nhắc người mua. payOS chuyển tiền qua kênh chi hộ (ba khóa `PAYOS_PAYOUT_*`,
  khác khóa thu tiền); sandbox giả lập, gồm cả thẻ. Mỗi khoản có một mã cố định dùng làm mã lệnh và khóa idempotency
  nên thử lại không chi hai lần. Cổng lỗi thì thử lại tối đa 8 lần, giãn dần; trong lúc đó quản trị viên không hoàn
  tay được (409). Cổng từ chối, hết lượt, vượt `PAYMENT_AUTO_REFUND_MAX` (mặc định 10 triệu) hoặc chưa cấu hình chi hộ
  thì khoản đó vào **Quản trị → Thanh toán** để hoàn tay rồi bấm "Đã xử lý". Tiền về muộn hoặc chuyển thừa vẫn xử lý tay.
- **Quyết toán cho shop** (sổ cái trong service payment): `order.delivered` mang số tiền của đơn → ghi + tiền người
  mua trả cho đơn và − phí sàn (tỉ lệ chốt lúc đặt, tính trên tiền hàng); `order.return_approved` → − tiền hoàn và
  + phí sàn của hàng trả (ngay lập tức). Mỗi khoản ghi một lần theo (loại, mã đơn/mã trả hàng). Doanh thu rút được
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
  nhận từ identity lúc gửi, gửi qua Resend (kèm `Idempotency-Key` = id email), lỗi tạm thời thử lại chậm dần (tối đa 8
  lần). Email có bảng hàng, tiền và nơi nhận của đơn (ordering gửi kèm trong sự kiện), nút mở đúng đơn đó (`?don=`).
  Stack Docker gửi mọi email thông báo vào **hộp thư thử Mailpit** (http://localhost:8025) qua `MAIL_CATCHER_URL`, nên
  dữ liệu demo không gửi nhầm cho người thật; địa chỉ trong `EMAIL_REAL_RECIPIENTS` vẫn nhận email thật qua Resend. Không
  có `MAIL_CATCHER_URL` lẫn `RESEND_API_KEY` thì ghi `SKIPPED`.
- **Chat hỗ trợ** (service chat, tách từ core): gửi tin bằng POST, nhận qua SSE `GET /support/stream`. Mỗi thay đổi
  hội thoại gọi `pg_notify` trong cùng transaction; luồng phát `changed` (gộp trong 100ms) kèm id hội thoại để web
  tải lại: người dùng chỉ nhận tín hiệu hội thoại của mình, quản trị viên nhận của mọi hội thoại. Web tải lại mỗi lần
  (nối lại) kết nối để bù tin lỡ; luồng bị từ chối thì hỏi lại 10 giây một lần cho tới khi nối lại được.
  Chọn SSE thay vì WebSocket vì WebSocket không đi qua rewrite của Next và proxy `@fastify/reply-from` của gateway,
  còn SSE là HTTP thường. LISTEN/NOTIFY dùng chung trong `@nextshop/platform/pg-listener` và `/sse` (notification
  cũng dùng). Tên shop của người bán lấy từ core qua `POST /internal/shops/lookup` (core tắt: chỉ thiếu tên shop).
  Nâng cấp từ bản cũ: `CORE_DATABASE_URL=... npm run import:core -w @nextshop/chat` chuyển hội thoại cũ trong core
  sang (giữ id tin nhắn, chạy lại không tạo trùng).
- **Chat người mua - shop** (service chat, schema `shop_chat`): mỗi cặp người mua - người bán một cuộc trò chuyện. Người
  mua mở đầu (kèm được sản phẩm đang xem), shop chỉ trả lời chứ không tự nhắn trước để tránh tin rác; người ngoài, kể cả
  quản trị viên, không đọc được (404). Mỗi bên lưu "đã đọc tới tin nào": số chưa đọc và dấu "Đã xem" tính từ đó. Tín hiệu
  tin mới đi chung luồng `GET /support/stream` (sự kiện `chats`) để web chỉ giữ một kết nối SSE cho chat. Tên shop, sản
  phẩm hỏi qua API nội bộ của core; core tắt thì cuộc đã có vẫn nhắn tiếp, chỉ không mở được cuộc mới.
- **Địa chỉ** theo hành chính 2 cấp (34 tỉnh thành, 3.321 phường/xã/đặc khu, không còn quận/huyện). Danh mục lấy từ Cục
  Thống kê, lưu sẵn trong `apps/web/public/dia-gioi`; có nghị quyết sắp xếp mới thì chạy lại
  `node apps/web/scripts/dia-gioi.mjs`. Địa chỉ cũ còn quận/huyện vẫn dùng được, mở ra sửa thì form nhắc chọn lại.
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
     lại → `stock.restocked` (ghi nhật ký đơn), giao không thành công → `order.cancelled` lý do `DELIVERY_FAILED` (nhập
     lại hàng đã xuất). Trạng thái của `catalog.reservations` chặn trả lại hoặc trừ kho hai lần.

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
| chat | Mọi chức năng khác chạy; khung chat báo lỗi khi gửi, web hỏi lại định kỳ | Web nối lại luồng và tải lại hội thoại |
| Redis | Đăng nhập và kiểm tra phiên trả 503 (phiên vừa dùng còn chạy thêm tối đa 15 giây nhờ cache của gateway); danh mục, đơn đang xử lý vẫn chạy; gateway tạm bỏ giới hạn tần suất; ordering mở cổng suất flash sale (kho vẫn chặn bán vượt) | Client tự nối lại |

- Lỗi do hạ tầng tạm mất (mất kết nối Postgres/Redis, mạng) không tính là một lượt thử của sự kiện: tin thử lại mãi
  (chậm dần, tối đa 30 giây một lần) tới khi được, nên Postgres tắt lâu cũng không đẩy tin vào DLQ.
  Lỗi dữ liệu/nghiệp vụ mới tính lượt và vào DLQ sau 4 lần.
- Tiến trình dừng ngoài ý muốn thì Docker tự chạy lại (`restart: unless-stopped`).
- Xử lý DLQ: `npm run dlq -- <consumer>` liệt kê tin (không lấy ra), `npm run dlq -- <consumer> replay [id]` đưa tin
  về hàng đợi chính sau khi đã sửa nguyên nhân (nhận trùng vẫn an toàn), `npm run dlq -- <consumer> drop <id>` bỏ tin.
  Consumer là tên hàng đợi của service: `identity`, `core`, `core.review`, `ordering`, `search`, `payment`, `notification`. Trong Docker:
  `docker compose exec core node /app/packages/platform/src/scripts/dlq.ts core`.

Môi trường đã có dữ liệu trước khi tách service (tài khoản và đơn hàng nằm trong schema `identity`, `ordering` của
database core) chép sang database của từng service một lần, chạy lại an toàn và không xóa gì ở core. Áp migration của
core trước (`npm run db:migrate`): migration 0007 dựng phần hàng đã giữ cho các đơn cũ để hủy/xuất kho chúng được.

```sh
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:from-core -w @nextshop/identity
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:from-core -w @nextshop/ordering
CORE_DATABASE_URL=postgres://nextshop:nextshop@localhost:5432/nextshop npm run import:core -w @nextshop/chat
```

Sau khi chép xong và kiểm tra, xóa các schema cũ `identity`, `ordering`, `support` khỏi database core. Script chỉ
xóa schema nào mà mọi bản ghi chính (người dùng, đơn, tin nhắn) đã có ở database của service mới; không có
`--confirm` thì chỉ in báo cáo. Không hoàn tác được: sao lưu database core trước.

```sh
npm run drop-legacy -w @nextshop/core               # kiểm tra
npm run drop-legacy -w @nextshop/core -- --confirm  # xóa
```

## Kubernetes (Helm)

Chart `deploy/helm/nextshop` triển khai 9 service và web. Hạ tầng (Postgres, Redis, RabbitMQ, Meilisearch,
kho S3) không nằm trong chart: dùng dịch vụ managed hoặc chart riêng. Mỗi namespace một bản cài; tên Service
giữ nguyên tên service (`gateway`, `core`...) nên web build với `API_GATEWAY_URL=http://gateway:8080`.

Chart không tạo Secret. Tạo trước Secret `nextshop-secrets` (đổi tên bằng `secretName`) bằng `kubectl`,
External Secrets hoặc Sealed Secrets, với các khóa:

| Khóa | Service | Bắt buộc |
|---|---|---|
| `INTERNAL_API_KEY` | tất cả | có |
| `IDENTITY_DATABASE_URL`, `JWT_PRIVATE_KEY` | identity | có |
| `DATABASE_URL` | core | có |
| `ORDERING_DATABASE_URL` | ordering | có |
| `PAYMENT_DATABASE_URL` | payment | có |
| `NOTIFICATION_DATABASE_URL` | notification | có |
| `CHAT_DATABASE_URL` | chat | có |
| `REDIS_URL` | identity, core, ordering, gateway | có |
| `RABBITMQ_URL` | identity, core, ordering, search, payment, notification | có |
| `MEILI_URL`, `MEILI_MASTER_KEY` | search | có |
| `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | media | có |
| `S3_PUBLIC_ENDPOINT` | media | không |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OTP_FROM_EMAIL` | identity | không |
| `RESEND_API_KEY` | identity, notification | không |
| `EMAIL_FROM` | notification | không |
| `OPENAI_API_KEY` | core | không |
| `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | payment | có khi `PAYMENT_PROVIDER=payos` (mặc định của chart) |
| `PAYOS_PAYOUT_CLIENT_ID`, `PAYOS_PAYOUT_API_KEY`, `PAYOS_PAYOUT_CHECKSUM_KEY` | payment | không (thiếu thì hoàn tiền bằng tay) |

Ở Kubernetes nên đặt `JWT_PRIVATE_KEY` (PKCS#8 PEM, EC P-256) để mọi bản identity ký cùng một khóa.

```bash
helm upgrade --install nextshop deploy/helm/nextshop -n nextshop --create-namespace \
  --set image.registry=ghcr.io/<tổ-chức> --set image.tag=<phiên-bản> --set ingress.host=shop.example.com
```

- **Migration**: pod chạy với `MIGRATE_ON_START=false`. Trước mỗi lần cài hoặc nâng cấp, Helm chạy Job
  `migrate-<service>` (hook `pre-install,pre-upgrade`) cho 6 service có database. Job lỗi (vd. file migration
  đã áp bị sửa, sai checksum) thì Helm dừng và bản đang chạy giữ nguyên. Xem log bằng `kubectl logs job/migrate-core`.
  Migration phải tương thích ngược với bản đang chạy (thêm cột/bảng trước, xóa ở bản sau), vì pod cũ vẫn chạy
  trong lúc rolling update.
- **Probe**: startup và liveness gọi `/health/live` (tiến trình còn sống), readiness gọi `/health` (phụ thuộc
  trả lời). Mất Postgres hay Redis thì pod ngừng nhận traffic nhưng không bị khởi động lại.
- **Tắt êm**: `preStop` chờ 5 giây cho load balancer bỏ pod, rồi service đóng luồng SSE và xử lý nốt request.
- **Mở rộng**: gateway có HPA (2–10 bản theo CPU); mọi service có PodDisruptionBudget `minAvailable: 1`.
- **Ingress** (nginx): tắt buffering, timeout đọc 1 giờ cho SSE.
- **NetworkPolicy**: pod NextShop chỉ nhận kết nối từ pod NextShop khác; web nhận từ ingress controller.
  Prometheus ở namespace khác cần thêm luật cho cổng 9464.
- **Metrics**: pod có annotation `prometheus.io/*`; dùng Prometheus Operator thì bật `podMonitor.enabled=true`.
- **Trace**: đặt `tracing.otlpEndpoint` (Tempo hoặc OpenTelemetry Collector, OTLP HTTP) để bật; mặc định lấy mẫu
  10% trace (`tracing.sampleRatio`). NetworkPolicy chỉ chặn chiều vào nên span gửi ra được.

CI chạy `helm lint`, `helm template` và kiểm schema bằng kubeconform.

Đặt `publicUrl` khi người dùng mở web qua cổng khác 80/443 hoặc qua HTTP (link trong email, Google OAuth, trang
về sau thanh toán dùng địa chỉ này); để trống thì là `https://<ingress.host>`.

### Cài thử trên cluster lab

`deploy/k8s-lab` cài cả hạ tầng lẫn NextShop lên một cluster kubeadm nhỏ (một máy worker, không có StorageClass,
HAProxy ingress qua NodePort 32080), không cần registry hay tên miền:

```bash
KUBECONFIG=<kubeconfig của lab> WORKER=ubuntu@192.168.29.21 deploy/k8s-lab/deploy.sh
```

- Build image bằng `docker compose`, gắn tag theo commit và nạp thẳng vào containerd của máy worker
  (`docker save | ssh ... ctr images import`, `imagePullPolicy: Never`). `SKIP_IMAGES=1` dùng lại image đã nạp.
- `infra.yaml`: Postgres, Redis, RabbitMQ, Meilisearch, SeaweedFS, Mailpit, mỗi thứ một bản, dữ liệu ở
  `/data/nextshop/<tên>` trên máy worker. Ở production service không tự tạo database nên script tạo sẵn.
- Lần đầu sinh mật khẩu ngẫu nhiên vào Secret `nextshop-infra` và `nextshop-secrets`; chạy lại thì giữ nguyên.
- `values.yaml`: một bản mỗi service, request bộ nhớ nhỏ, không HPA/PDB, cookie không `Secure` (HTTP), thanh toán
  và vận chuyển giả lập, email vào Mailpit.
- Địa chỉ dùng tên miền miễn phí sslip.io trỏ về IP máy worker: web `http://nextshop.<IP>.sslip.io:32080`,
  hộp thư thử `http://<IP>:32025`, kho S3 (trình duyệt tải ảnh lên) `http://<IP>:32333`.
- Cuối cùng nạp dữ liệu demo (`SEED=0` để bỏ qua); tài khoản như ở dev.

## Quan sát hệ thống

Phần chung của mọi service nằm trong `@nextshop/platform/service` (`createServiceApp`):

- **Correlation id**: gateway đặt `x-request-id` (nhận từ client nếu hợp lệ, không thì tạo mới) và trả lại trong
  response. Mỗi service chạy request trong ngữ cảnh AsyncLocalStorage (`@nextshop/platform/context`): mọi dòng log có
  `correlationId`, lời gọi API nội bộ gửi kèm header, sự kiện phát ra ghi `correlationId`. Saga đặt hàng dùng
  `checkoutId` làm correlation id của mọi sự kiện (một lần đặt hàng trải qua nhiều request: đặt, trả tiền, webhook);
  log "Nhận đặt hàng" nối mã request với `checkoutId`. Consumer xử lý sự kiện trong ngữ cảnh đó và ghi một dòng
  "Đã xử lý sự kiện" cho mỗi tin.
- **Log**: JSON (pino) ra stdout, có `service`, `correlationId` (và `traceId` khi bật tracing); mỗi request một
  dòng (trừ healthcheck).
- **Trace** OpenTelemetry (`@nextshop/platform/tracing`, import đầu tiên trong `server.ts` của mỗi service): bật khi
  đặt `OTEL_EXPORTER_OTLP_ENDPOINT` (compose mặc định `http://tempo:4318`; đặt rỗng để tắt). Span tự động cho HTTP vào
  (tên theo route mẫu), `fetch` ra (API nội bộ, payOS, Resend; gửi kèm `traceparent` nên service sau nối tiếp trace)
  và truy vấn Postgres. Sự kiện ghi `traceparent` vào envelope lúc vào outbox; consumer tạo span `process <loại>` là
  con của span đã phát sự kiện, nên một lần đặt hàng (gateway → ordering → core → payment → notification) nằm trong
  một trace dù relay gửi sau. `OTEL_TRACES_SAMPLER_ARG` (0..1) đặt tỉ lệ lấy mẫu; request đã có `traceparent` theo
  quyết định của bên gọi.
- **Metrics** Prometheus ở cổng nội bộ `METRICS_PORT` (compose đặt 9464; không qua gateway nên không lộ ra
  ngoài): `http_server_duration_seconds` theo route mẫu, `events_handled_total` theo hàng đợi/loại/kết quả (`ok`,
  `duplicate`, `retry`, `outage`, `dlq`), `event_handler_duration_seconds`, `outbox_published_total`, cùng metric
  mặc định của Node (bộ nhớ, event loop lag, GC).
- **Health**: `/health/live` (tiến trình còn sống, cho liveness probe) và `/health` của từng service (kiểm tra
  Postgres/Redis/LISTEN..., cho readiness). Mọi service dừng êm khi nhận SIGTERM: đóng HTTP (kể cả luồng SSE), rồi
  relay, consumer, kết nối database.

Stack quan sát cho dev (`infra/observability/`):

```sh
docker compose --profile app --profile observability up -d
```

- Grafana http://localhost:3001 (admin / `GRAFANA_PASSWORD`, mặc định `admin`): dashboard **NextShop — tổng quan
  service** (request/giây, tỉ lệ 5xx, p95, route chậm nhất, sự kiện theo kết quả, độ dài hàng đợi gồm retry/DLQ,
  bộ nhớ, event loop lag, log cảnh báo/lỗi lọc theo correlation id).
- Log trong Grafana → Explore → Loki (Alloy đọc stdout container qua Docker socket). Truy một lần đặt hàng:
  `{service=~".+"} |= "<x-request-id>"` ra dòng "Nhận đặt hàng" có `checkoutId`, rồi
  `{service=~".+"} | correlation_id="<checkoutId>"` ra mọi bước saga ở core, ordering, payment, notification.
- Trace trong Grafana → Explore → Tempo (tìm theo service, route, thời gian; xem bản đồ service). Từ một dòng log
  có `traceId`, nút **traceId** mở trace; từ một span, **Logs for this span** mở log của trace đó.
- Prometheus http://localhost:9090, tab Alerts: `ServiceDown`, `HighErrorRate`, `SlowRequests`, `EventsToDlq`,
  `DlqNotEmpty`, `InfrastructureOutage` (`infra/observability/alerts.yml`; nối Alertmanager khi chạy thật).

## Thử tải (k6)

Kịch bản trong `load/k6/`, chạy qua web như trình duyệt (`/api/v1`). Mọi request đến từ một IP nên phải nới giới hạn
tần suất của gateway khi thử, ví dụ chạy stack với `RATE_LIMIT_PER_MINUTE=1000000 AUTH_RATE_LIMIT_PER_MINUTE=1000`.

```sh
# Flash sale: QUOTA suất, BUYERS lượt mua dồn cùng lúc. Đạt khi số đơn nhận ≤ QUOTA, phần còn lại 409, không 5xx.
docker run --rm --network host -v "$PWD/load/k6:/scripts:ro" grafana/k6 run \
  -e BASE_URL=http://127.0.0.1:3000 -e QUOTA=100 -e BUYERS=400 /scripts/flash-sale.js
# Tải thường ngày: xem danh mục, tìm kiếm, xem đơn, đặt hàng COD tăng dần tới PEAK_RPS; đo cả thời gian saga.
docker run --rm --network host -v "$PWD/load/k6:/scripts:ro" grafana/k6 run \
  -e BASE_URL=http://127.0.0.1:3000 -e PEAK_RPS=60 /scripts/checkout.js
```

Kết quả tham khảo trên một máy dev (stack Docker đầy đủ): flash sale 400 lượt / 100 suất → đúng 100 đơn, kho bán
100/100, p95 ~220 ms; tải thường ngày ~156 request/giây, 0% lỗi, p95 đặt hàng ~23 ms, saga hoàn tất p95 ~1 giây.
Kịch bản tự thêm hàng vào kho sản phẩm thử: chỉ chạy trên môi trường thử.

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
| `POST /auth/login` | Đăng nhập; khóa 15 phút sau 5 lần sai từ một IP hoặc 20 lần sai từ mọi IP. `remember: false` (bỏ chọn "Ghi nhớ đăng nhập"): cookie mất khi đóng trình duyệt, phiên server hết hạn sau 12 giờ không dùng |
| `POST /auth/logout` | Hủy phiên phía server |
| `GET /auth/me` | Người dùng hiện tại |
| `GET /auth/google/start`, `/callback`, `/challenge`, `POST /auth/google/verify` | Đăng nhập Google + OTP qua email |
| `POST /auth/password/forgot` | Gửi link đặt lại mật khẩu (hạn 30 phút, một lần dùng) tới email; trả 202 như nhau dù email có tài khoản hay không; mỗi email 1 lần/phút |
| `POST /auth/password/reset` | Đặt mật khẩu mới bằng token trong link; thu hồi mọi phiên cũ, gỡ khóa đăng nhập sai, đăng nhập bằng phiên mới |
| `PATCH /me` | Sửa tên, số điện thoại |
| `POST /me/email`, `POST /auth/email/confirm` | Đổi email: gửi link tới email mới, chỉ đổi khi link được xác nhận |
| `POST /me/password` | Đổi mật khẩu (cần mật khẩu hiện tại; sai tính vào khóa đăng nhập); đăng xuất thiết bị khác. Tài khoản Google chưa có mật khẩu trả 409 `PASSWORD_NOT_SET` |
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
| `GET /catalog/products?ids\|category\|sellerId\|flash\|minPrice\|maxPrice\|minRating\|inStock\|mall\|sort\|limit\|offset` | Danh mục sản phẩm (kèm số còn bán được), lọc và phân trang |
| `GET /catalog/home`, `GET /catalog/products/by-slug/:slug` | Các khối trang chủ; một sản phẩm theo đường dẫn |
| `GET/PATCH /me/cart`, `POST /me/cart/merge`, `GET /me/wishlist`, `PUT/DELETE /me/wishlist/:productId` | Giỏ hàng và sản phẩm yêu thích của tài khoản |
| `POST /media/uploads` | Người bán/quản trị viên xin vé tải ảnh: `{ contentType, size }` → `{ uploadId, uploadUrl, headers, expiresAt }` |
| `POST /media/uploads/:id/complete` | Kiểm tra ảnh vừa PUT, tạo bản hiển thị + thumbnail → `{ image: { url, thumbnailUrl, width, height } }` |
| `GET /media/files/:id/display.webp`, `thumb.webp` | Ảnh đã xử lý (công khai) |
| `GET /payments/checkouts/:id`, `.../qr.svg` | Thông tin chuyển khoản VietQR của lần đặt hàng (người mua), ảnh mã QR |
| `POST /payments/webhook/payos` | Webhook payOS (công khai, xác thực bằng chữ ký) |
| `POST /payments/sandbox/checkouts/:id/pay` | Giả lập chuyển khoản (chỉ khi `PAYMENT_PROVIDER=sandbox`) |
| `GET/PUT/DELETE /payments/refund-account` | Tài khoản ngân hàng nhận tiền hoàn của người mua |
| `GET /admin/payments/issues`, `POST /admin/payments/issues/:id/resolve` | Đối soát: khoản cần xử lý, đánh dấu đã xử lý |
| `GET /seller/payouts` | Shop: số dư (chờ, rút được, đang chi, đã chi), các khoản gần đây, lệnh chi |
| `GET /admin/payouts`, `POST /admin/payouts`, `POST /admin/payouts/:id/paid`, `.../cancel` | Số dư các shop, lập lệnh chi, ghi đã chuyển khoản, hủy lệnh |
| `GET /notifications?before=&limit=`, `POST /notifications/read` | Thông báo của tôi và số chưa đọc; đánh dấu đã đọc (theo `ids` hoặc tất cả) |
| `GET /notifications/stream` | Luồng thông báo thời gian thực (SSE; `Last-Event-ID` hoặc `?after=` để nhận bù) |
| `POST /newsletter/subscribe` | Đăng ký nhận tin (không cần tài khoản): gửi email xác nhận, trả 202 như nhau dù email đã đăng ký hay chưa; mỗi email 1 lần/phút |
| `POST /newsletter/confirm`, `POST /newsletter/unsubscribe` | Xác nhận (link hạn 24 giờ, dùng một lần) / hủy nhận tin bằng token trong link của email |
| `GET /search?q=&category=&minPrice=&maxPrice=&sort=&limit=&offset=` | Tìm sản phẩm (service search): `ids` theo thứ tự liên quan, `total`, số kết quả theo ngành hàng; `sort`: `relevance`, `price_asc`, `price_desc`, `rating` |
| `PUT/DELETE /catalog/products/:id` | Người bán tạo, sửa, xóa sản phẩm của mình; quản trị viên duyệt nội dung và flash sale |
| `GET /catalog/products/:id/versions` | Lịch sử phiên bản và kết quả kiểm duyệt AI (người bán: sản phẩm của mình) |
| `POST /catalog/products/:id/stock`, `PUT /catalog/products/:id/low-stock-threshold` | Nhập kho (theo số chênh lệch), ngưỡng cảnh báo tồn thấp |
| `GET /vouchers` | Voucher đang dùng được |
| `GET /shops/:id` | Gian hàng công khai kèm số sản phẩm, đã bán, điểm đánh giá |
| `GET/PUT /me/shop`, `GET /me/shop-applications`, `POST /shop-applications` | Gian hàng của mình (sửa giới thiệu, giờ làm việc), hồ sơ mở shop của người mua |
| `GET /admin/shop-applications`, `POST /admin/shop-applications/:id/approve`, `POST /admin/shop-applications/:id/reject` | Duyệt hoặc từ chối hồ sơ mở shop |
| `GET /admin/shops` | Danh sách gian hàng đang hoạt động kèm chủ shop |
| `GET/POST /seller/vouchers`, `POST /seller/vouchers/:code/status` | Voucher của shop: tạo, tạm dừng, mở lại |
| `GET/POST /seller/flash-sales` | Người bán đăng ký flash sale (% giảm, số suất cam kết) |
| `GET /admin/flash-sales`, `POST /admin/flash-sales/:id/approve`, `.../reject`, `.../end` | Duyệt, từ chối, dừng flash sale |
| `GET /seller/boosts`, `PUT /seller/boosts/:productId`, `GET /admin/boosts` | Đẩy top (gắn nhãn tài trợ cho sản phẩm) |
| `GET /finance/commission`, `PUT /admin/finance/commission` | Tỉ lệ phí sàn |
| `GET /reviews/summary`, `GET/POST /catalog/products/:id/reviews` | Đánh giá (chỉ người đã nhận hàng, mỗi người một lần; kèm tối đa 5 ảnh tải lên NextShop) |
| `GET /me/reviews` | Id các sản phẩm mình đã đánh giá (kể cả đang chờ duyệt) |
| `GET /seller/reviews`, `PUT/DELETE /seller/reviews/:id/reply` | Người bán xem và trả lời đánh giá sản phẩm của mình |
| `GET /admin/moderation`, `POST /admin/moderation/:id/approve`, `.../reject`, `GET /seller/moderation` | Hàng đợi kiểm duyệt nội dung |
| `GET /support/conversation`, `POST /support/messages` | Chat hỗ trợ của người dùng (chỉ hội thoại của mình) — service chat |
| `GET /support/stream` | Tín hiệu thời gian thực (SSE) khi hội thoại đổi: của mình, hoặc mọi hội thoại với quản trị viên |
| `GET /chats`, `GET /chats/:id/messages?before=`, `POST /chats/:id/messages`, `POST /chats/:id/read` | Chat người mua - shop của người đang đăng nhập: danh sách, tin nhắn, trả lời, đánh dấu đã đọc — service chat |
| `POST /chats/shops/:sellerId/messages` | Người mua nhắn cho shop (kèm `productId` nếu hỏi về một sản phẩm) |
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

Vận đơn: bàn giao phải chọn đơn vị vận chuyển và mã vận đơn (hoặc "Shop tự giao"); danh sách đơn vị và link tra cứu nằm ở
`packages/contracts/src/shipping.ts`. Shop cập nhật hành trình (đang vận chuyển, đang giao, giao không thành công kèm lý
do) qua `POST /seller/orders/:id/shipment/progress`, sửa vận đơn qua `PUT /seller/orders/:id/shipment`; mỗi lần ghi vào
nhật ký đơn. Người mua bấm "Đã nhận được hàng" (`POST /me/orders/:id/received`) hoặc shop báo khách đã nhận. Đơn đang
giao chỉ hủy được sau khi giao không thành công ("Hàng đã về shop"): kho nhập lại hàng, đơn đã trả trước được hoàn tiền.
**NextShip (giả lập)** (`SHIPPING_SANDBOX=true`, bật sẵn khi dev và trong stack Docker, tắt ở production) tự sinh mã và
tự chạy hành trình, mỗi chặng `SHIPPING_SANDBOX_STEP_SECONDS` giây. Chưa nối API của đơn vị vận chuyển thật.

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
| `npm run dev:services` / `dev:identity` / `dev:core` / `dev:ordering` / `dev:search` / `dev:media` / `dev:payment` / `dev:notification` / `dev:chat` / `dev:gateway` | Chạy tất cả hoặc riêng từng service |
| `npm run db:migrate` | Áp migration PostgreSQL của identity, core và ordering |
| `npm run db:seed` | Nạp dữ liệu demo của identity, core, ordering và chat (chạy lại không tạo bản trùng) |
| `npm run search:reindex` | Dựng lại index tìm kiếm từ danh mục của core |
| `npm run build` | Build mọi workspace |
| `npm run lint` | ESLint |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy test của mọi workspace (test của các service cần `npm run infra:up`) |
| `npm run test:e2e` | Test bằng trình duyệt: mua hàng, thanh toán, trả hàng, các trang. Cần stack đang chạy đã nạp dữ liệu demo, và `npx playwright install --only-shell chromium` một lần. Test đặt đơn thật nên đừng chạy vào dữ liệu cần giữ; đổi địa chỉ bằng `E2E_BASE_URL` |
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

### Quên và đổi mật khẩu

**Đăng nhập → Quên mật khẩu?** mở `/quen-mat-khau`. Identity gửi qua Resend (cùng `RESEND_API_KEY`/`OTP_FROM_EMAIL`
với OTP) link `<GOOGLE_AUTH_ORIGIN>/dat-lai-mat-khau#token=...`. Token 32 byte ngẫu nhiên, Redis chỉ lưu hash,
hạn 30 phút, dùng một lần; yêu cầu link mới làm link cũ hết hiệu lực. Token nằm sau dấu `#` nên không đi qua
server web, log hay header Referer. Đặt lại xong thì mọi phiên cũ bị thu hồi (kẻ đã chiếm phiên cũng bị đăng
xuất), khóa đăng nhập sai của email được gỡ, và người dùng được đăng nhập luôn. Tài khoản tạo qua Google cũng
dùng cách này để tạo mật khẩu.

Chưa cấu hình `RESEND_API_KEY` và không phải production: response trả thêm `devResetUrl`, trang hiện link để
bấm thử. Production thiếu cấu hình email thì trả 503. Ở chế độ thử của Resend (`onboarding@resend.dev`), email
chỉ gửi được tới chính email của tài khoản Resend.

Đang đăng nhập thì đổi mật khẩu ở **Tài khoản → Thiết lập → Hồ sơ** (`POST /me/password`).

### Đăng ký nhận tin

Form ở chân trang gọi `POST /newsletter/subscribe` của service notification (bảng
`notification.newsletter_subscribers`). Đăng ký theo kiểu double opt-in: email ở trạng thái `PENDING` cho tới khi
người nhận bấm link xác nhận trong email, chỉ `SUBSCRIBED` mới được gửi bản tin. Mỗi email đều có link hủy
(`UNSUBSCRIBED`), đăng ký lại phải xác nhận lại. Trang `/nhan-tin` chỉ gửi yêu cầu khi người dùng bấm nút, nên
trình quét link của hộp thư không tự xác nhận hay hủy thay. Email gửi bằng `RESEND_API_KEY`/`EMAIL_FROM` của
notification; chưa cấu hình và không phải production thì response trả `devConfirmUrl` để thử.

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
  từ khóa, khớp nguyên từ), gồm cả ảnh đính kèm khi có khóa; bị gắn cờ thì nhận HTTP 202. Câu trả lời của shop bị gắn cờ
  thì từ chối luôn (422) để shop viết lại.

Nội dung chờ duyệt nằm ở **Quản trị → Kiểm duyệt nội dung**; duyệt thì core đăng nội dung với quyền của người gửi
(không qua AI lần nữa).

Đánh giá chỉ nhận từ người mua có đơn đã giao chứa sản phẩm đó. Các chính sách riêng của sàn như danh mục hàng cấm
cần quy tắc bổ sung.

### Dev server từ thiết bị khác

Để mở dev server từ điện thoại hoặc máy khác trong mạng LAN, khai báo hostname (không kèm cổng)
trong `apps/web/.env.local`:

```dotenv
NEXT_ALLOWED_DEV_ORIGINS=192.168.1.10,*.ngrok-free.app
```
