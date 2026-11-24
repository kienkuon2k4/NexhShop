This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).
[![Architecture diagram of kienkuon2k4/nexhshop](https://gitdiagram.com/kienkuon2k4/nexhshop/diagram.png)](https://gitdiagram.com/kienkuon2k4/nexhshop?utm_source=readme&utm_medium=picture)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

### Kiểm duyệt nội dung

Thêm `OPENAI_API_KEY` vào `.env.local` và khởi động lại Next.js. API phía máy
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

Worker cần Node.js 22.13 trở lên và một broker RabbitMQ. Mặc định worker dùng
`amqp://localhost` và lưu dữ liệu trong `.nextshop.sqlite` ở thư mục dự án.
Có thể cấu hình bằng `RABBITMQ_URL` và `NEXTSHOP_DB_PATH`.

```sh
npm run orders:worker
node --test src/server/order-store.test.mjs
```

Worker đọc yêu cầu đã lưu từ `OrderStore.enqueue()` và gửi mã yêu cầu vào
hàng đợi RabbitMQ. Giao diện checkout hiện vẫn dùng luồng cũ.

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
