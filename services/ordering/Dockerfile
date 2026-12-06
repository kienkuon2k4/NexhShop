# Build từ thư mục gốc repo: docker build -f services/ordering/Dockerfile .
# Không có bước build: Node chạy thẳng TypeScript bằng type stripping.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/core/package.json services/core/
COPY services/identity/package.json services/identity/
COPY services/gateway/package.json services/gateway/
COPY services/ordering/package.json services/ordering/
COPY services/payment/package.json services/payment/
COPY services/notification/package.json services/notification/
COPY services/search/package.json services/search/
COPY services/media/package.json services/media/
COPY services/order-worker/package.json services/order-worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/platform/package.json packages/platform/
RUN npm ci --omit=dev --workspace @nextshop/ordering
COPY packages/contracts packages/contracts
COPY packages/platform packages/platform
COPY services/ordering services/ordering
# Dữ liệu demo cho src/scripts/seed-demo.ts (danh mục sản phẩm vẫn khai báo trong web).
COPY apps/web/src/data apps/web/src/data
USER node
WORKDIR /app/services/ordering
EXPOSE 4200
CMD ["node", "src/server.ts"]
