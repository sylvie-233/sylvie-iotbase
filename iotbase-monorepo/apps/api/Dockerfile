
# 基础镜像可通过构建参数替换为国内镜像站，例如：
#   docker compose build --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:24-alpine
ARG NODE_IMAGE=node:24-alpine

# ---------- 构建阶段：安装依赖并构建 API 及其 workspace 依赖 ----------
FROM ${NODE_IMAGE} AS build

WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com

RUN npm config set registry "$NPM_REGISTRY" \
 && npm install -g pnpm@10.17.1 --no-fund --no-audit \
 && pnpm config set registry "$NPM_REGISTRY"

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/console/package.json apps/console/package.json
COPY apps/emulator/package.json apps/emulator/package.json
COPY packages/cache/package.json packages/cache/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/mqtt/package.json packages/mqtt/package.json
COPY packages/observability/package.json packages/observability/package.json
COPY packages/queue/package.json packages/queue/package.json
COPY packages/rule-engine/package.json packages/rule-engine/package.json
COPY packages/ai/package.json packages/ai/package.json
COPY packages/tsconfig/package.json packages/tsconfig/package.json
COPY packages/tsdb/package.json packages/tsdb/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/utils/package.json packages/utils/package.json

RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @iotbase/api... build

RUN pnpm --filter @iotbase/api --prod deploy --legacy /app/deploy

# ---------- 运行阶段 ----------
FROM ${NODE_IMAGE} AS runner

ENV NODE_ENV=production \
    API_PORT=3000 \
    TZ=Asia/Shanghai

WORKDIR /app

COPY --from=build --chown=node:node /app/deploy/package.json ./package.json
COPY --from=build --chown=node:node /app/deploy/dist ./dist
COPY --from=build --chown=node:node /app/deploy/node_modules ./node_modules

# OTA 固件存储目录（命名卷首次初始化时继承该目录的属主）
RUN mkdir -p /app/storage/ota && chown -R node:node /app/storage

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
