# Build từ thư mục gốc repo: docker build -f services/notification/Dockerfile .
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
RUN npm ci --omit=dev --workspace @nextshop/notification
COPY packages/contracts packages/contracts
COPY packages/platform packages/platform
COPY services/notification services/notification
USER node
WORKDIR /app/services/notification
EXPOSE 4600
CMD ["node", "src/server.ts"]
