# syntax=docker/dockerfile:1

# ---------- 依赖安装 ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY server/package.json server/
COPY desktop/package.json desktop/
COPY admin-web/package.json admin-web/
RUN npm ci --workspace @wordfloat/server --workspace @wordfloat/contracts --workspace @wordfloat/admin-web --include-workspace-root

# ---------- 编译 ----------
FROM deps AS build
COPY packages/contracts packages/contracts
COPY server server
COPY admin-web admin-web
RUN npm run build -w @wordfloat/contracts \
    && npm run build -w @wordfloat/server \
    && npm run build -w @wordfloat/admin-web

# ---------- 生产依赖（在带编译工具的镜像里安装 better-sqlite3） ----------
FROM deps AS prod-deps
RUN npm ci --omit=dev --workspace @wordfloat/server --workspace @wordfloat/contracts --include-workspace-root \
    && npm cache clean --force

# ---------- 运行时 ----------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/wordfloat.db

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY server/package.json server/
COPY desktop/package.json desktop/
COPY admin-web/package.json admin-web/

COPY --from=prod-deps /app/node_modules node_modules
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/admin-web/dist admin-web/dist
COPY server/migrations server/migrations

RUN mkdir -p /data && chown -R node:node /data /app
USER node

EXPOSE 3000
CMD ["node", "server/dist/index.js"]