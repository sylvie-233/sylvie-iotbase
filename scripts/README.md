# 本地中间件

| 服务 | 端口 | 凭据 |
| --- | --- | --- |
| MySQL 8 | 3306 | root / `iotbase123`，库 `iotbase` |
| Redis 7 | 6379 | 密码 `iotbase123` |
| EMQX 5 | 1883（MQTT）、8083（WS）、18083（Dashboard） | admin / `public` |
| TDengine 3 | 6030（原生）、6041（REST） | root / `taosdata` |

```bash
# 启动 / 停止
docker compose -f scripts/docker-compose.yml up -d
docker compose -f scripts/docker-compose.yml down

# 重置全部数据（谨慎）
docker compose -f scripts/docker-compose.yml down -v
```

- `init/` 下的 `*.sql` 只在 MySQL 数据卷为空时自动执行；已有数据卷时用 `pnpm db:init`（在 `iotbase-monorepo` 下）手动执行。
- `emqx/emqx.conf` 将认证与 ACL 回调指向宿主机 `http://host.docker.internal:3000`，即本机运行的 API；API 未启动时设备无法接入，属预期行为。
- 若修改 `.env`，同时同步 `iotbase-monorepo/apps/api/.env`。
