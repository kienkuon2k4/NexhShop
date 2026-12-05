# Build từ thư mục gốc repo: docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/order-worker/package.json services/order-worker/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --workspace @nextshop/web

FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @nextshop/web

FROM node:22-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXTSHOP_DATA_DIR=/app/apps/web/data
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
RUN mkdir -p "$NEXTSHOP_DATA_DIR" && chown node:node "$NEXTSHOP_DATA_DIR"
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
