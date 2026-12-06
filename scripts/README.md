# 本地中间件

| 服务 | 端口 | 凭据 |
| --- | --- | --- |
| MySQL 8 | 3306 | root / `iotbase123`，库 `iotbase` |
| Redis 7 | 6379 | 密码 `iotbase123` |
| EMQX 5 | 1883（MQTT）、8083（WS）、18083（Dashboard） | admin / `public` |
| TDengine 3 | 6030（原生）、6041（REST） | root / `taosdata` |

`--profile apps` 额外提供三端容器：API（3000）、控制台（3001，Nginx）、模拟器（3002，Next standalone）。

`--profile obs` 额外提供可观测性容器：Grafana（3003，admin / admin）、Prometheus（9090）、Tempo（3200，OTLP 4317/4318）。

```bash
# 仅中间件（配合本机 pnpm dev 热更新）
docker compose -f scripts/docker-compose.yml up -d

# 全栈（中间件 + API + 控制台 + 模拟器，首次会构建镜像）
docker compose -f scripts/docker-compose.yml --profile apps up -d --build

# 可观测性（Tempo / Prometheus / Grafana）
docker compose -f scripts/docker-compose.yml --profile obs up -d

# 停止（down 会停止所有 profile 的容器，保留数据卷）
docker compose -f scripts/docker-compose.yml down

# 重置全部数据（谨慎）
docker compose -f scripts/docker-compose.yml down -v
```

- `init/` 下的 `*.sql` 只在 MySQL 数据卷为空时自动执行；已有数据卷时用 `pnpm db:init`（在 `iotbase-monorepo` 下）手动执行。
- `emqx/emqx.conf` 将认证与 ACL 回调指向宿主机 `http://host.docker.internal:3000`，即 API 的 3000 端口；本机 `pnpm dev` 与全栈容器（API 发布 3000）两种模式都适用。因此 API 需先运行，EMQX 的认证资源会在 API 上线后约 15 秒自动恢复。
- 若改为纯容器内网络，可把 emqx.conf 的两个 URL 改成 `http://api:3000/...`（仅全栈模式可用）。
- 若修改 `.env`，同时同步 `iotbase-monorepo/apps/api/.env`；修改 `EMQX_CALLBACK_TOKEN` 需同步 `emqx.conf` 的 `x-emqx-token`。
- 构建默认使用 `node:24-alpine` / `nginx:1.29`，并优先复用本地已有的同名基础镜像（tag 必须完全一致）。若本地是其他版本，用 `NODE_IMAGE` / `NGINX_IMAGE` 指向本地 tag 即可零拉取构建（可在 `scripts/.env` 设置，示例见 `.env.example`）；国内拉取慢时也可指向镜像站。Dockerfile 已移除 BuildKit syntax 前端引用，不再额外拉取 `docker/dockerfile` 镜像。
