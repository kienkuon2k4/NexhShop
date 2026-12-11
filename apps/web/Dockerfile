# Build từ thư mục gốc repo: docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/core/package.json services/core/
COPY services/identity/package.json services/identity/
COPY services/gateway/package.json services/gateway/
COPY services/ordering/package.json services/ordering/
COPY services/payment/package.json services/payment/
COPY services/notification/package.json services/notification/
COPY services/chat/package.json services/chat/
COPY services/search/package.json services/search/
COPY services/media/package.json services/media/
COPY packages/contracts/package.json packages/contracts/
COPY packages/platform/package.json packages/platform/
RUN npm ci --workspace @nextshop/web

FROM deps AS build
# Rewrite /api/v1 -> gateway được ghi vào bản build, nên địa chỉ gateway phải có lúc build.
ARG API_GATEWAY_URL=http://gateway:8080
ENV NEXT_TELEMETRY_DISABLED=1 \
    API_GATEWAY_URL=$API_GATEWAY_URL
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @nextshop/web

FROM node:22-alpine AS runner
# Server của web gọi thẳng gateway lúc dựng trang; chạy ở nơi khác thì đặt lại API_GATEWAY_URL.
ARG API_GATEWAY_URL=http://gateway:8080
ENV NODE_ENV=production \
    API_GATEWAY_URL=$API_GATEWAY_URL \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
