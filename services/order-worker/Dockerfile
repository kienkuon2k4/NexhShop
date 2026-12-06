# Build từ thư mục gốc repo: docker build -f services/order-worker/Dockerfile .
FROM node:22-alpine
ENV NODE_ENV=production \
    NEXTSHOP_DB_PATH=/data/nextshop.sqlite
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
RUN npm ci --omit=dev --workspace @nextshop/order-worker
COPY packages/contracts packages/contracts
COPY services/order-worker services/order-worker
RUN mkdir -p /data && chown node:node /data
USER node
WORKDIR /app/services/order-worker
CMD ["node", "src/order-worker.mjs"]
