
# 基础镜像可通过构建参数替换为国内镜像站
ARG NODE_IMAGE=node:24-alpine

# ---------- 构建阶段 ----------
FROM ${NODE_IMAGE} AS build

WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com
ARG API_BASE_URL=http://api:3000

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

# standalone 输出 + 构建期注入 API 代理地址
ENV NEXT_STANDALONE=1
ENV API_BASE_URL=$API_BASE_URL
RUN pnpm --filter @iotbase/emulator... build

# ---------- 运行阶段 ----------
FROM ${NODE_IMAGE} AS runner

ENV NODE_ENV=production \
    PORT=3002 \
    HOSTNAME=0.0.0.0 \
    TZ=Asia/Shanghai

WORKDIR /app

COPY --from=build --chown=node:node /app/apps/emulator/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/emulator/.next/static ./apps/emulator/.next/static
COPY --from=build --chown=node:node /app/apps/emulator/public ./apps/emulator/public

USER node

EXPOSE 3002

CMD ["node", "apps/emulator/server.js"]
