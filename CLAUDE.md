# CLAUDE.md

本文件为 Claude 在此代码库中工作时提供指导。

## 仓库定位

「Sylvie IoTBase」物联网基础开发平台：`docs/` 为功能清单与设计参考，`scripts/` 为本地中间件编排，`iotbase-monorepo/` 为 pnpm + Turbo 工作区（Hono API + React 管理控制台 + Next.js 设备模拟器）。按功能模块逐步建设，对标阿里云 IoT / 华为云 IoT / ThingsBoard / JetLinks 的企业基线。

## 文档职责对照

| 文件 | 职责 |
|---|---|
| `docs/客户使用说明.md` | 零基础运维 / 值班 / 业务同事的使用手册：菜单白话说明、业务场景步骤、常见问题与名词解释 |
| `docs/项目使用说明.md` | 技术 / 实施版使用手册：环境准备、启动、闭环上手、控制台各模块、模拟器、开放 API、运维与 FAQ、二次开发 |
| `docs/平台能力与开发指南.md` | 能力明细、技术栈、目录结构、容器化、设备联调、开放 API 与模块进度（README 的详细版） |
| `docs/MQTT设备接入协议.md` | 设备端协议：认证、Topic、上下行报文、应答与超时、示例与排错 |
| `docs/物联网基础开发平台功能清单*.md` | 功能基线与优先级参考 |

修改端口、命令、环境变量、系统配置键、报文格式时，必须同步更新上述使用文档。

## 架构与数据流

```
设备 --MQTT--> EMQX --(HTTP 认证/ACL 回调)--> API /internal/emqx/*
                    │
                    └── 上行 topic ──> API MQTT 消费（ingest）──> TDengine 时序写入
                                              │                      └── 历史查询 / 聚合
                                              ├──> MySQL 设备影子 / 在线状态 / 指令日志
                                              ├──> 规则引擎（阈值 / 事件 / 离线）
                                              └──> Redis 指标计数（消息 TPS / 在线数）
管理控制台 (Vite) --REST--> API (Hono) --SQL--> MySQL / TDengine / Redis
```

- 设备身份：一机一密。`clientId = deviceId`，`username = productKey`，`password = deviceSecret`，EMQX 通过 HTTP 回调调用 API 校验。
- MQTT Topic 约定见 `packages/mqtt/src/topics.ts`，形如 `iot/{productKey}/{deviceId}/thing/property/post`。
- 元数据（产品、物模型、设备、用户、告警规则）存 MySQL；遥测与事件存 TDengine；在线状态、影子、指标存 MySQL / Redis。

## 代码结构

| 路径 | 职责 |
|---|---|
| `scripts/docker-compose.yml` | 中间件（MySQL 8 + Redis 7 + EMQX 5 + TDengine 3）；`--profile apps` 额外提供 API / 控制台 / 模拟器容器，`--profile mq` 提供可选 RabbitMQ / Kafka（KRaft），`--profile obs` 提供 Tempo / Prometheus / Grafana；`init/` 下 SQL 首次启动自动执行 |
| `scripts/observability/` | Tempo / Prometheus / Grafana 配置、预置看板与告警规则 |
| `scripts/emqx/emqx.conf` | EMQX 5 认证（HTTP 密码认证）与 ACL（HTTP 授权）配置 |
| `iotbase-monorepo/apps/api` | Hono API。分层：`routes/` 用 `@hono/zod-openapi` 声明接口 → `controllers/` → `services/` → `sql/` 参数化 SQL。`mqtt/` 为接入与发布，`tsdb/` 为 TDengine 访问，`jobs/` 为定时任务 |
| `iotbase-monorepo/apps/console` | React + Vite 管理控制台，Tailwind v4 + SWR + Zustand + ECharts |
| `iotbase-monorepo/apps/emulator` | Next.js 15 设备模拟器 Device Studio：预设设备模板、MQTT WebSocket 引擎、可视化控制面板，`/api` 经 rewrites 代理到 API |
| `packages/types` | 共享类型、枚举、DTO |
| `packages/db` | Drizzle schema（仅类型映射）+ mysql2 连接池 + 参数化查询封装 |
| `packages/cache` | Redis / 内存双后端缓存、限流计数 |
| `packages/mqtt` | mqtt.js 客户端封装、Topic 约定与通配订阅 |
| `packages/tsdb` | TDengine REST 客户端（建库建表、写入、查询） |
| `packages/observability` | OpenTelemetry 初始化 / `withSpan`、Prometheus 指标注册与记录函数 |
| `packages/queue` | BullMQ 队列 / Worker 封装（Redis 连接、前缀、默认重试） |
| `packages/rule-engine` | 规则条件评估、作用域、模板渲染、DAG 构建 / 校验 / 执行器（纯逻辑，无 DB） |
| `packages/ai` | OpenAI 兼容模型调用、知识库 BM25 检索、远程 MCP 客户端 |
| `packages/logger` | pino 日志，模块子日志 |
| `packages/utils` | ID / 密钥生成、分页、时间、脱敏等纯函数 |

## 本地开发

```powershell
pwsh ./manage.ps1 up          # 启动中间件
pwsh ./manage.ps1 stack       # 全栈容器（--profile apps，构建 API/控制台/模拟器）
cd iotbase-monorepo
pnpm install                  # npmmirror 镜像
pnpm db:init                  # 执行 scripts/init/*.sql（幂等）
pnpm dev                      # api:3000 · console:3001 · emulator:3002
```

- EMQX Dashboard：<http://localhost:18083>（admin / public）
- TDengine REST：<http://localhost:6041>（root / taosdata）
- API 文档：<http://localhost:3000/api/docs>
- 设备模拟器：<http://localhost:3002>
- 后台巡检参数：`JOBS_ENABLED` / `DEVICE_SWEEP_INTERVAL_MS` / `COMMAND_SWEEP_INTERVAL_MS` / `COMMAND_SWEEP_TIMEOUT_SEC`（见 `apps/api/.env.example`）
- MQTT 认证自检：`pwsh ./scripts/diagnose-mqtt.ps1`（容器 / EMQX 配置 / 日志 / 容器到宿主回调）或 `pnpm --filter @iotbase/api diagnose:mqtt`；Windows 控制台 UTF-8 由 `apps/api/scripts/console-utf8.mjs` 与 `manage.ps1` 处理
- 可选消息桥接：`pwsh ./manage.ps1 mq`（RabbitMQ 5672/15672、Kafka 宿主机 29092 / 容器内 9092），规则动作配置 `KAFKA_BROKERS` / `RABBITMQ_URL` 后生效。
- 可选可观测性：`docker compose -f scripts/docker-compose.yml --profile obs up -d`（Grafana 3003 / Prometheus 9090 / Tempo 3200），`OTEL_ENABLED=true` 后导出链路；规则队列依赖 Redis。
- 容器化运行：`manage.ps1 stack` 等价于 `docker compose -f scripts/docker-compose.yml --profile apps up -d --build`；仅中间件模式与全栈模式共用数据卷，但端口互斥。

## 容器化约定

- 三个应用各自带 `Dockerfile`，compose `apps` profile 编排；构建上下文统一为 `../iotbase-monorepo`（相对 `scripts/`），配合根 `.dockerignore`。
- API：`pnpm --filter @iotbase/api... build` 后 `pnpm --filter @iotbase/api --prod deploy --legacy`，运行 `node dist/main.js`；环境变量走 compose（DB/Redis/TDengine/MQTT/JOBS_*），生产必须覆盖 `JWT_SECRET`。
- 控制台：Vite 构建 + `nginx:1.27-alpine`，`apps/console/nginx.conf` 托管 SPA、`/api` 反代 `api:3000`（Docker DNS resolver 变量写法）。
- 模拟器：`NEXT_STANDALONE=1` 与 `API_BASE_URL=http://api:3000` 作为构建参数，运行 `node apps/emulator/server.js`；浏览器仍直连宿主 `ws://localhost:8083/mqtt`。
- EMQX 回调使用 `http://host.docker.internal:3000`，本机开发与全栈容器（API 发布 3000）都适用；若只用容器内网络可改为 `http://api:3000`（仅全栈模式）。
- 修改端口、环境变量、`emqx.conf`、构建参数时，同步更新 `scripts/.env.example`、README 与 `docs/项目使用说明.md`。
- Dockerfile 不使用 `# syntax=docker/dockerfile:1`（避免国内额外拉取前端镜像）；基础镜像默认 `node:24-alpine` / `nginx:1.29`（与常见本地镜像一致），`NODE_IMAGE` / `NGINX_IMAGE` 可通过 compose build args 覆盖。

## 实现约定

- 所有 HTTP 接口统一返回 `{ code, message, data }`，成功 `code=200`；分页统一 `{ list, total, page, pageSize, totalPages }`。
- OpenAPI 由 `@hono/zod-openapi` 的 `createRoute` 声明自动生成，不手写 spec。
- 数据库访问使用参数化 SQL，语句集中在 `apps/api/src/sql/*.sql.ts`，返回 `{ sql, params }`。
- 日志统一使用 `@iotbase/logger`，不直接用 `console.*`（启动期配置校验除外）。
- 时间统一北京时间；MySQL 存 `DATETIME`，TDengine 写入 ISO/本地时间字符串。
- 设备密钥只在创建设备时明文返回一次，落库存哈希；重置密钥同样只返回一次。
- MySQL 8 默认 `caching_sha2_password`：mysql2 连接（API 连接池与 `db:init`）需 `allowPublicKeyRetrieval: true`（本地/内网开发）；生产环境建议启用 TLS（`ssl`）。
- 遥测数据只进 TDengine；MySQL 只保留设备最新值 / 影子的轻量快照，避免双写全量历史。
- 前端登录态存 `localStorage`（`iotbase_token`），请求带 `Authorization: Bearer`。
- 管理端页面：深色侧边栏 + 浅色内容区，主色氧化青 `#0e7c7b` / 深蓝 `#0b1f33`，风格参考 ThingsBoard / JetLinks。

## 认证与权限

- 登录：`POST /api/auth/login`（`username` + `password`），返回 JWT + 用户权限点；默认管理员 `admin / Admin@123456`（初始化 SQL 种子）。
- 密码使用 Node `scrypt`（`scrypt$salt$hash`）落库，`sys_user.password_hash` 需 `VARCHAR(255)`。
- JWT 使用 `jose` HS256，有效期由 `JWT_EXPIRES_IN` 控制；Token 带 `jti` 并写入 `sys_user_session`（IP / UA / 过期时间），`authenticate` 校验后从缓存（60s）加载用户与权限点，停用账号立即无法访问。
- 会话管理：`GET /api/auth/sessions`、`DELETE /api/auth/sessions/{id}`、`POST /api/auth/sessions/revoke-others`；撤销写 Redis `auth:session:revoked:{jti}` 并在后续请求返回 401；退出登录撤销当前会话，修改密码撤销其他设备；每 5 分钟最多更新一次 `last_seen_at`，后台每 6 小时清理 30 天前过期/撤销记录。
- 权限点为 `域:动作` 字符串（见 `packages/types/src/permissions.ts`），路由用 `requirePermission(...codes)` 保护；超级管理员绕过校验。
- 所有非 GET 请求经 `auditMiddleware` 写入 `sys_audit_log`（敏感字段脱敏），登录成功 / 失败由 AuthService 单独记录。
- 登录接口按 IP + 用户名限流（10 次 / 5 分钟）。
- 开放 API Key：`sys_api_key` 存 SHA-256 哈希、范围权限、每分钟 / 每日配额与有效期；`authenticate` 识别 `Authorization: Bearer iotb_ak_...` 或 `X-API-Key`，构造 `permissions = scopes` 的合成用户（`id=0`，`username=apikey:<name>`），超出配额返回 429；明文仅创建时返回，撤销立即失效。控制台 `/api-keys`，权限 `apikey:view/manage`。
- 权限点种子在 `scripts/init/01-auth.sql`，新增模块时同步追加权限点并授予 admin 角色（`INSERT IGNORE ... WHERE r.code='admin'`）。

## 产品与物模型

- 产品 `iot_product`：`product_key` 创建时生成（12 位大写字母数字）或用户指定（8-32 位大写字母数字），不可修改；状态 `dev / published / disabled`。
- 物模型 `iot_thing_model` 一张表承载三类元素：`kind=property/service/event`，`(product_id, kind, identifier)` 唯一；标识符全局不可重复，规则 `^[a-zA-Z][a-zA-Z0-9_]*$`。
- 物模型保存为「全量替换」：前端提交完整 `{ properties, services, events }`，服务端在事务内删除后重建。
- 属性规格（单位 / 最值 / 步长）存 `specs` JSON；服务入参 / 出参存 `input_schema` / `output_schema` JSON；事件参数存 `output_schema`。
- MySQL 连接启用 `jsonStrings: true`，JSON 列以字符串返回；读取时仍需兼容对象形态（`parseJson` 同时处理 string / object）。
- 设备接入 Topic 中的 `productKey` 取产品 `product_key`，`deviceId` 取设备表的 `device_id`。

## 设备与影子

- 设备 `iot_device`：`device_id`（16 位十六进制，全局唯一，MQTT clientId）与 `secret_hash`（sha256）；密钥只在注册 / 重置时返回一次明文，前端用凭证弹窗展示并要求保存。
- 状态机：`inactive`（未激活）→ `online` / `offline`（由 MQTT 上下线事件维护）；`disabled` 由管理端设置，停用设备认证直接拒绝。
- 在线设备不允许「重置为未激活」或删除；删除时同时删除影子。
- 离线巡检：`jobs/background.ts` 每 `DEVICE_SWEEP_INTERVAL_MS`（默认 60s）扫描 `status=online` 且 `last_seen_at` 超过系统配置 `device.offline_threshold_minutes`（默认 5）的设备，标记离线并 emit `DEVICE_OFFLINE`（触发离线告警）；`JOBS_ENABLED=false` 可关闭全部后台巡检。
- 设备影子 `iot_device_shadow`：`desired` / `reported` 两个 JSON + `version`；期望值与上报值都用 `JSON_MERGE_PATCH` 合并并递增版本。
- 产品列表的 `deviceCount` 来自 `iot_device` 子查询，新增设备后需 `mutate` 产品数据。
- 批量注册最多 50 台，命名规则 `前缀-01`；返回的凭证数组可复制为 CSV。
- 设备分组：`iot_device_group` + `iot_device.group_id`（单分组）；`/api/device-groups` CRUD，删除分组会把组内设备置为未分组；设备列表 `groupId` 支持具体 id 与 `-1`（未分组），`POST /api/devices/assign-group` 批量设置（最多 500 台）。
- 设备导入导出：`GET /api/devices/export` 按筛选导出最多 5000 条 CSV；`POST /api/devices/import` 逐行校验 ProductKey/分组，单行失败不阻断其他行，成功设备返回一次性密钥与失败明细。

## MQTT 接入与时序数据

- EMQX 回调接口在 `/internal/emqx/auth` 与 `/internal/emqx/acl`（不走 JWT），校验 `x-emqx-token`（`EMQX_CALLBACK_TOKEN`，与 emqx.conf 一致）。服务账号 `MQTT_USERNAME/MQTT_PASSWORD` 认证为超管并放行全部主题；设备只允许 `iot/{productKey}/{deviceId}/thing/*`。
- EMQX 5.9 的 HTTP 认证/授权以响应体 `{"result":"allow"|"deny"}` 判定，回调必须返回 HTTP 200（4xx/5xx 会被视为 ignore），因此 deny 也返回 200。
- 上行订阅默认使用共享订阅 `$share/{MQTT_SHARE_GROUP}/iot/+/+/thing/#`；不支持共享订阅的 broker（如 aedes）设 `MQTT_SHARE_GROUP=` 为空即可退化为普通订阅。
- 上行处理在 `mqtt/ingest.ts`：属性上报写 TDengine + 合并影子 reported + 维护在线状态 / 最后活跃 / 消息计数；物模型已定义属性时未知标识符会被丢弃（仅记录日志与刷新最后活跃）；事件上报写 `device_event`；服务应答与属性设置应答通过 `events` 总线上抛（M5 命令模块订阅）。下行发布用 `publishDownlink()`，要求 API 的 MQTT 连接在线。
- MQTT 客户端（`packages/mqtt` 与模拟器）开启 `reconnectOnConnackError`：EMQX 认证资源启动期短暂 down、返回 Not authorized 时仍会按 `reconnectPeriod` 重试并自动恢复。
- 设备事件历史：`GET /api/devices/{id}/events`（`range=1h|24h|7d|30d` 或 start/end，分页）查询 TDengine `device_event`；遥测历史 `GET /api/devices/{id}/telemetry` 返回最近窗口并升序，`GET /api/devices/{id}/telemetry/export` 导出原始 CSV（最多 5000 条）。
- 历史遥测导入：`POST /api/telemetry/import`（multipart CSV，权限 `telemetry:import`，单次 20000 行 / 10MB）逐行校验设备、物模型属性、时间与值类型；`preserveTimestamp` 直接写 TDengine，不做 ±7 天时钟修正；不触发规则、不更新在线状态 / 影子，重复（设备 + 属性 + 时间）以后者覆盖。控制台 `/telemetry` 头部「导入历史数据」复用该接口。
- TDengine 结构：库 `TDENGINE_DB`（默认 iotbase），超级表 `telemetry(ts, val, str_value)` 与 `device_event(ts, payload)`；`value` 是保留字，数值列统一叫 `val`。子表命名 `t_{deviceId}_{identifier}` / `e_{deviceId}_{eventId}`（经 safeIdentifier 清洗）。
- 时序 SQL 全部经纯函数构建（`buildSchemaStatements` / `buildTelemetryInsertStatements` / `buildEventInsertStatement` / `buildSeriesSql`），便于单测与真实 TDengine 校验；修改列名时同步查询映射。
- 设备模拟器：`apps/api/scripts/simulate-device.mjs <productKey> <deviceId> <secret> [broker]`，上报属性并响应 property/set、service call。

## 指令下发与影子同步

- 指令日志 `iot_command_log`：`command_type=service|property_set`，请求号 `request_id` 唯一，状态机 `pending → sent → success/failed/timeout`（15 秒无应答判超时）。
- 服务调用：校验物模型服务存在、设备在线 → 下发 `thing/service/{serviceId}/call`（payload 含 `id`），设备应答 `.../reply` 后由事件总线更新日志；`code=0/200` 视为成功。
- 属性设置：合并影子 `desired` 后，设备在线则下发 `thing/property/set` 并记录日志；离线仅保存期望值。
- 设备上线（MQTT 连接事件或首次上行）时自动同步影子期望值：`desired` 非空则下发 property/set，日志 `created_by` 为空。
- 属性设置应答成功且 data 为对象时，合并进影子 `reported`。
- 控制台设备详情「指令调试」面板按物模型输入参数动态生成表单，记录每 3 秒刷新。
- 超时兜底：后台任务每 `COMMAND_SWEEP_INTERVAL_MS`（默认 60s）把创建超过 `COMMAND_SWEEP_TIMEOUT_SEC`（默认 120s）仍为 pending/sent 的指令置为 `timeout`，服务启动时先补偿一次。

## 告警

- 规则 `iot_alarm_rule`：`threshold`（属性比较）/ `event`（物模型事件）/ `offline`（设备离线）；作用域支持产品、单设备、设备分组与标签（任一标签命中），阈值/事件规则必须指定产品，离线规则至少指定产品或设备。
- 规则引擎字段：`conditions`（多条件，最多 10 个）、`condition_logic`（AND/OR）、`actions`（动作数组，最多 10 个）、`scope_tags`、`scope_group_id`、`for_seconds`（阈值条件持续秒数）、`hit_count`、`last_triggered_at`。旧规则无 `conditions` 时回退到 `identifier/operator/threshold`；无 `actions` 时默认创建告警。
- 规则引擎订阅内部事件：属性上报用「最新值状态（内存 + 影子兜底）」评估阈值规则（未命中则清除同规则同设备的未清除告警并重置持续时间）、事件上报按事件标识/级别过滤后以事件参数评估条件、设备离线触发离线规则、设备上线自动清除离线告警。`for_seconds` 使用缓存键 `rule:sustain:{ruleId}:{devicePk}`，每个连续命中周期只执行一次动作。
- 动作执行器 `executeActions`：alarm（复用 `raise`）、notify（`notifyChannelService.sendCustom`）、http（模板渲染 + 5s 超时）、mqtt（`publishDownlink`）、kafka / rabbitmq（`mq-bridge.service` 惰性连接，Kafka Topic+Key、RabbitMQ 队列或 Topic 交换器，支持重试；未配置 `KAFKA_BROKERS` / `RABBITMQ_URL` 时失败并记录）、command（`commandService.sendService` / `setPropertyDesired`）、transform（`renderTransform` 模板映射写入本次执行的 `vars`，后续动作可用 `{{vars.key}}`；声明式，不执行任意代码）；每个动作可带 `when` 条件（动作级分支），不满足时跳过并在执行记录标记 `skipped`；单个动作失败不影响其他动作，结果写入 `iot_rule_execution`（按规则+设备 5 秒节流）并累加 `hit_count`。
- 规则调试 `POST /api/alarm-rules/{id}/test` 只评估条件与动作预览，无副作用；执行记录 `GET /api/alarm-rules/{id}/executions` 分页返回；规则详情 `GET /api/alarm-rules/{id}`。
- 可视化编排：`graph` JSON 保存节点 id/type/position、`joinMode`、条件组索引、连线、`dagConcurrency` 与 `dagFailurePolicy`。`dag=true` 时由 `@iotbase/rule-engine` 的 `buildRuleDag` 校验，`executeRuleDag` 按连线执行：条件 / 条件组节点 `sourceHandle=true/false` 走满足/不满足出口；节点 `joinMode=first` 首个被选中的入边到达即执行，`joinMode=all` 等待所有入边结算后执行一次；全部入边未选中则节点 skipped 并向下游传播；动作并发受 `dagConcurrency` 限制，失败策略 `abort` 会中止后续动作。环/未知节点保存时拒绝；历史 `graph` 无 `dag` 标记时仍按 conditions/actions 线性执行。
- 条件组节点 ID 为 `group-{n}`，携带 `conditionIndices` 与 `groupLogic`；动作支持 `delaySeconds`（≤300s，Worker 内等待）与每日 `windowStart/windowEnd`（北京时间 HH:mm，支持跨午夜，窗口外记 skipped）。执行记录 `detail.dag` 保存节点状态、`startedAt` 与 `durationMs`，控制台执行记录弹窗回放节点路径与耗时。
- 规则模板在 `config/rule-templates.ts`，`GET /api/alarm-rules/templates` 返回高温 / 低电量 / 离线模板；控制台新建规则弹窗可一键填充。
- 控制台 `/alarms/designer` 使用 `@xyflow/react` 画布，条件节点带双出口，支持拖拽连线、重置连线、节点配置、严格汇聚、条件组、动作执行时机、DAG 并发/失败策略与调试路径展示，需 `alarm:manage`。
- 版本与指标：`iot_rule_version` 在每次创建/更新后保存规则快照（`INSERT ... SELECT MAX(version)+1`，唯一键冲突重试）；`GET /{id}/versions`、`POST /{id}/rollback`（以快照更新并生成新版本）；`GET /{id}/stats` 返回命中次数、近 7 天执行趋势与最近 500 条执行记录的动作成功/失败统计。
- 收敛：同一规则 + 同一设备存在 `active/acknowledged` 告警时只累加 `event_count` 与 `last_at`，不重复建单；告警级别 `critical/major/minor/info`。
- 静默窗口：告警清除后 `silence_minutes` 分钟内再次触发时重新打开同一条记录（status=active、次数 +1、清空确认/清除信息），不新建记录、不重复推送；0 表示关闭。
- 生命周期：`active → acknowledged → cleared`（支持人工确认/清除与条件恢复自动清除，`auto_cleared` 标记）；`POST /api/alarms/batch` 批量确认/清除（最多 200 条）。
- 规则列表缓存 `alarm:rules:{productId}`（30s），规则 CRUD 后必须 `delByPrefix('alarm:rules:')` 失效。
- 控制台：`/alarms` 台账（统计、近 7 天趋势、过滤、批量确认/清除、详情 JSON），`/alarms/rules` 规则管理，`/alarms/channels` 通知渠道（需 `alarm:manage`）。
- 通知渠道：`sys_notify_channel`（generic/wecom/dingtalk/feishu，Webhook URL + enabled），`GET/POST/PUT/DELETE /api/notify-channels` 与 `POST /{id}/test`；新告警写入后并发推送到所有启用渠道（5s 超时、失败仅日志）；`sys_config.alarm.webhook_url` 仍作为通用 Webhook 并行生效；收敛更新与静默重开不推送。
- 导出：`GET /api/alarms/export` 按筛选返回 CSV（BOM、最多 5000 条），控制台告警中心提供下载按钮；CSV 统一走 `utils/csv.ts` 转义。

## 监控大盘与系统配置

- `GET /api/dashboard/overview`：设备状态分布、产品数、产品设备排行 Top 5、今日/近 24 小时消息量、每分钟消息数与 TPS 估算、告警统计/近 7 天趋势与最近 5 条告警；控制台保留 60 秒兜底轮询，正常情况下由 SSE 快照驱动。
- 实时事件流 `GET /api/stream`（SSE，控制台用 fetch 携带 Authorization 头）：推送设备上下线、属性上报（同一设备 2 秒节流）、设备事件、告警变化、指令回执与大盘快照；大盘快照 800ms 去抖 + 15s 周期兜底，事件按权限点过滤。控制台 `useLiveStream` 用全局 SWR `mutate` 触发相关缓存刷新，断线 1s 起指数退避重连（最长 30s）。
- 消息指标由 `metrics.service` 写入 Redis 三级桶：日（`metrics:msg:day:*`）、小时（`metrics:msg:hour:*`，26h）、分钟（`metrics:msg:min:*`，180s）；`REDIS_ENABLED=false` 时退化为进程内存。
- 系统参数 `sys_config`（键值 JSON）：类型化定义在 `apps/api/src/config/settings.ts`（分组 / 类型 / 默认值 / 校验）；`configService.list()` 合并注册表与数据库行（缺失时返回默认值），`GET/PUT /api/system/configs`，权限点 `system:manage`。设置页按类型渲染开关 / 下拉 / 数字 / 文本 / JSON，并支持恢复默认。
- 品牌与功能开关通过公开接口 `GET /api/system/branding`（加入 auth 的 `PUBLIC_PATHS`）提供给登录页、侧栏与文档标题；控制台 `useBranding()` 每 60 秒刷新。`feature.emulator_enabled` 控制模拟器入口，`telemetry.default_range` 控制全局时序页默认区间。
- 运营报表 `GET /api/reports/operation`（权限 `report:view`）：按 `startTime/endTime/productId` 汇总当前设备状态、区间活跃设备（TDengine 中上报过遥测且当前仍存在的设备）、每日遥测 / 事件消息、区间新增告警、级别分布、Top 5 告警设备、30 分钟确认率与平均确认 / 清除耗时；`GET /api/reports/export` 导出同一份 CSV。控制台 `/reports` 支持近 7/30 天、本月、上月与自定义范围（≤366 天）。
- Webhook：`sys_webhook` 保存 URL / 加密密钥 / 订阅事件 / 启用，`sys_webhook_delivery` 保存每次投递；`POST /api/webhooks` 等 CRUD、`POST /{id}/test` 与 `GET /api/webhooks/deliveries`，权限 `webhook:view/manage`。`webhook.service.init()` 订阅内部事件（设备上下线 / 设备事件 / 属性上报 / 告警 / 指令回执 / OTA 进度），请求体 `{id,event,occurredAt,data}`，可选 `X-IoTBase-Signature: sha256=HMAC-SHA256(secret, body)`，5s 超时 + 最多 3 次尝试；配置缓存 10s，CRUD 后失效。控制台 `/webhooks` 管理配置、测试与投递记录。
- OpenAPI 文档 `/api/docs`（Scalar），JSON `/api/openapi.json`；新增路由后无需额外维护文档。外部系统通过 `/api/auth/login` 获取 JWT 调用开放接口。

## 设备模拟器（apps/emulator）

- Next.js 15 App Router + Tailwind v4 + Zustand（persist，`skipHydration` 后手动 rehydrate）+ Motion；端口 3002。`next.config.ts` 将 `/api/*` rewrites 到 `API_BASE_URL`（默认 127.0.0.1:3000），因此浏览器不需要 CORS 配置。
- 浏览器通过 **MQTT over WebSocket** 直连 EMQX 8083 端口（`ws://localhost:8083/mqtt`，设置里可改），使用与真实设备相同的一机一密凭证（clientId=deviceId / username=productKey / password=secret），EMQX 认证/ACL 回调照常生效。
- 预设：`src/lib/presets.ts` + `preset-extra.ts` 定义电灯 / 风扇 / 空调 / 传感器 / 插座 / 烟雾 / 门窗 / 窗帘 / 净化器 / 门锁十类模板（物模型 + 默认状态 + 上报/指令行为），添加设备时自动创建「模拟·」开头的产品并写入物模型；已有产品按属性标识符猜测类型，否则为通用设备（按物模型动态生成控制项）。
- 引擎 `src/lib/engine.ts`：每台设备一个 mqtt client，断线自动重连；周期上报 `property/post`，处理 `property/set` 与 `service/{id}/call` 并发布对应 reply（code 0/200）；本地操作经 `setLocal` 防抖补报；日志与计数写回 store（每设备最多 80 条）。
- 状态与凭证仅存本机 `localStorage`（`iotbase_emulator_v1`），秘密值不要依赖它做生产安全；移除本机模拟不会删除平台设备。
- persist 使用 `skipHydration` + 手动 rehydrate；`store.ts` 的 guarded storage 在 hydration 完成前屏蔽 `setItem`，避免启动期任意 set 用空设备列表覆盖已保存数据。设置抽屉提供设备 JSON 导出 / 导入，并提示 `localhost` 与 `127.0.0.1` 属于不同浏览器源。
- 视觉规范：暗色「工作室」主题（`#060a10` 底 + 琥珀 `#f2b455` / 青 `#5fd0c3` / 冰蓝 `#63b3ff` / 紫 `#a48cff`），CSS/SVG 设备艺术（灯泡发光、风扇随档位变速、空调气流、传感器双环仪表），卡片弹簧入场与指令闪烁动效。


## 数字孪生场景（平面图）

- 表：`iot_scene`（名称/描述/分组/楼层/背景图 data URL/缩略图/画布宽高）、`iot_scene_device`（场景 + 设备 + 百分比坐标 x/y + 标签/图标，`(scene_id, device_pk)` 唯一）与 `iot_scene_share`（token 唯一、名称、`expires_at`、创建人；初始化见 `scripts/init/17-scene-share.sql`）。
- 平面图以压缩后的 JPEG Data URL 存 MySQL（`MEDIUMTEXT`），不依赖文件卷；列表接口只返回缩略图与墙体/房间绘制数据（用于卡片预览），详情返回完整平面图。
- API：`GET/POST /api/scenes`、`GET/PUT/DELETE /api/scenes/{id}`、`POST /api/scenes/{id}/duplicate`（连同平面图/绘制/设备位置复制）、`PUT /api/scenes/{id}/layout`（全量替换，最多 200 台，坐标 0-100）、`GET /api/scenes/{id}/alarms`（场景内设备未清除告警）、`GET /api/scenes/{id}/telemetry`（影子 reported + 物模型名称/单位）、`GET/POST /api/scenes/{id}/shares`、`DELETE /api/scenes/{id}/shares/{shareId}`；列表/详情返回 `groupName`/`floorNo`，详情含同组 `floors` 摘要；权限 `scene:view/manage`，种子授权 admin/operator/viewer。
- 公开分享：`GET /api/public/scenes/{token}`（完整场景）与 `GET /api/public/scenes/{token}/live`（告警 / 遥测 / 设备状态），仅 GET 且在 auth 的 `PUBLIC_SCENE_RE` 放行；token 为 `randomBytes(24).toString('base64url')`，`expires_at` 为空表示永久。
- 控制台：`/scenes` 列表（搜索、绘制预览、复制/删除）与 `/scenes/:id` 平面图（`pages/scenes/*`）；平面图叠加未清除告警（节点红圈/数量角标、工具栏汇总、选中设备告警详情，告警中心支持 `?keyword=` 深链）与最新遥测（工具栏「遥测」开关，节点下方显示两个属性值，数据取自影子 reported）；多楼层通过 `group_name` + `floor_no` 将同组场景作为楼层切换（详情页楼层标签、添加楼层，各楼层独立背景/绘制/布局）；编辑模式支持上传平面图、墙体/房间绘制（`drawing_data`，百分比坐标 + 1% 网格吸附、墙体端点吸附）、拖动房间/墙体、房间右下角缩放、墙体端点编辑、50%–200% 画布缩放、从设备库拖拽/点击添加、指针拖动节点、标签、预览与 PNG 导出（`lib/image.ts`，导出包含墙体/房间）；设备状态通过 SSE（`/scenes` 加入 `useLiveStream` 刷新前缀）与 10 秒轮询更新。告警节点带 `scene-alarm-ring` 脉冲与 `scene-alarm-pulse` 顶部图标，工具栏「告警声」用 Web Audio 播放新告警提示音；「整理布局」支持网格 / 等距 / 居中，房间与墙体支持 Ctrl+C / Ctrl+V 复制粘贴。`/share/scene/:token` 为公开只读大屏（`pages/share/PublicScenePage.tsx`），展示平面图、状态、告警浮层、遥测、提示音与全屏，10 秒刷新；画布按场景原始宽高比 + 视口高度计算 `maxWidth`，竖版平面图不会因 `maxHeight` 被压缩变形。

## 资源库（设备模板 / 部件 / 素材）

- 表：`iot_device_template`（名称唯一、`thing_model` JSON 快照、`default_tags`）、`iot_thing_part`（`kind + identifier` 唯一、`definition` JSON）、`iot_asset`（图片 `data_url` MEDIUMTEXT，单张 ≤ 512KB）；初始化 SQL 见 `scripts/init/15-resource.sql`。
- API：`/api/device-templates`（列表 / 详情 / 从产品创建 / 更新（可 `syncFromProductId` 重新同步物模型）/ 删除 / `POST {id}/apply` 创建产品并写入物模型）、`/api/thing-parts`（列表 / 创建 / `POST bulk` 冲突跳过 / 删除）、`/api/assets`（列表 / 上传 / 删除）。权限 `resource:view/manage`，种子已授权 admin/operator（manage）与 viewer（view）。
- 控制台 `/resources?tab=templates|parts|assets`；产品物模型编辑器的「从部件库导入」会追加部件并检查标识符冲突，保存物模型后生效。
- 模板应用失败时删除已创建的空产品；模板 / 部件快照需剥离物模型元素的 `id`，避免复用旧主键。

## OTA 固件升级

- 表：`iot_firmware`（产品 + 版本唯一、`storage_path`、SHA-256、状态）、`iot_ota_task`（目标类型 / 计数 / 状态 / `rollback_task_id`）、`iot_ota_task_device`（任务 + 设备唯一、进度 / 尝试 / 前版本 / `previous_firmware_id`），初始化见 `scripts/init/16-ota.sql`；权限 `ota:view/manage`。
- 固件文件存 `OTA_STORAGE_DIR`（Docker 卷 `ota-data`），上传走 multipart `POST /api/ota/firmwares`；下载使用 HMAC 签名 URL `GET /api/ota/firmwares/{id}/download?expires=&signature=`，该路径在 auth 的 `PUBLIC_PATH_RE` 中放行（仅 GET），签名密钥与有效期见 `env.ota`。
- MQTT Topic：下行 `thing/ota/upgrade`（`thingTopics.otaUpgrade`），上行 `thing/ota/progress`（`thingTopics.otaProgress`）。ingest 只解析进度并通过 `PlatformEvents.OTA_PROGRESS` 事件交给 `ota.service`，避免 ingest ↔ service 循环依赖；`otaService.start()` 在 main 中注册监听。
- 任务创建在事务内写入任务与设备明细（每批 200 行）；在线设备立即发布，离线设备在 `DEVICE_ONLINE` 时由 `dispatchPendingForDevice` 补发。`refreshTask()` 按设备状态聚合计数并给出 running/success/failed/partial；`sweepTimeouts()` 由后台巡检标记超时。
- 设备 `success` 时更新 `iot_device.firmware_version`；升级前版本与固件 ID 在创建任务时快照，回滚默认选择成功设备的主流前版本。重试只重置 failed/timeout；取消把非终态设备置为 skipped。
- 控制台 `/ota?tab=firmwares|tasks`；设备模拟器订阅 `thing/ota/upgrade` 并模拟下载 / 安装进度上报。

## 可观测性、规则队列与限流

- `packages/observability`：`initTracing()` 手工初始化 OTel SDK（OTLP HTTP，默认关闭，`OTEL_ENABLED=true` 生效），`withSpan()` 包裹 HTTP / MQTT / 规则动作 / 队列任务；`prom-client` 注册 HTTP、MQTT、限流、规则、队列与错误指标。`GET /api/metrics` 公开（设置 `METRICS_TOKEN` 后需 Bearer），`/api/observability/alerts` 接收 Grafana 告警并转发通知渠道（`OBSERVABILITY_ALERT_TOKEN` 可选）。
- HTTP 观测中间件在 `middleware/observability.ts`（提取 `traceparent`、写 `x-trace-id`、按 `c.req.routePath` 记录低基数指标）；错误处理器补充 `iotbase_errors_total`。
- `packages/queue`：BullMQ 封装；`queues/rule.queue.ts` 负责规则动作队列（`RULE_QUEUE_*`），Worker 在 API 进程内启动（`RULE_WORKER_ENABLED`），队列不可用时 `enqueueRuleAction` 返回 `unavailable` 并由 `alarm.service.dispatchActions` 回退同步执行；队列满直接丢弃并记录执行。
- `packages/rule-engine`：纯逻辑包（无 DB / 无日志），API 通过 `buildRuleDag` + `executeRuleDag` 执行 DAG，动作副作用由回调注入；新增节点类型或执行语义时优先在包内实现并补测试。
- 规则评估仍在事件循环内；命中后 `dispatchActions` 先做 `rate.rule_actions_per_minute` 限频，再入队。`executeQueued` 重新加载规则与设备后执行 `executeActions`，执行记录 / 命中计数在 Worker 中写入。
- 限流配置来自 `config/settings.ts` 的 `rate.*` 分组，`rate-limit.service` 进程内缓存 30 秒。MQTT 在 `processMessage` 解析前检查设备 / 产品 TPS；网络动作（http / mqtt / kafka / rabbitmq）在 `executeAction` 中使用 Redis 熔断状态，`ActionCircuitOpenError` 记为 skipped 并计入 `circuit_open` 指标。
- 观测栈：`docker compose -f scripts/docker-compose.yml --profile obs up -d`；Grafana <http://localhost:3003>（admin/admin），Prometheus 抓取 `host.docker.internal:3000/api/metrics`，Tempo 接收 OTLP 4318。

## AI 能力

- 表：`iot_ai_model`（密钥 AES-256-GCM 加密，`AI_SECRET_KEY`）、`iot_ai_agent`（模型 / 工具 / 知识库 / MCP / Skill 绑定）、`iot_ai_skill`（提示词 + `tool_keys`）、`iot_ai_knowledge_base` / `iot_ai_document` / `iot_ai_chunk`、`iot_ai_conversation` / `iot_ai_message`、`iot_ai_approval`、`iot_ai_mcp_server`、`iot_ai_api_key`（SHA-256 哈希 + `scopes`）、`iot_ai_audit`；初始化见 `scripts/init/18-ai.sql`（19 补充 approval.message_id，20 Skill，21 API Key）。
- `packages/ai`：`chatCompletion` 调用 OpenAI 兼容 `/chat/completions`（支持 tools），`chunkText` + `tokenize` + `searchChunks` 实现 Redis/MySQL 上的 BM25，`connectMcpServer` 支持远程 SSE / Streamable HTTP（不支持 stdio），`createMcpHttpHandler` 提供 Streamable HTTP MCP Server（按请求动态取工具，Hono 直接返回 Response）。
- Agent 与 Skill：Agent 是完整助手实例（模型 / 提示词 / 知识库 / MCP / 工具）；Skill 是复用能力包，本身不绑定模型。`ai-chat.service.ts` 合并 Agent `toolKeys` 与启用 Skill 的 `toolKeys`，并把 Skill 提示词追加到系统提示词。
- API：`/api/ai/*` 提供模型、Agent、Skill、内置工具、知识库、MCP 客户端、对话、确认、API Key 与审计；权限 `ai:view/chat/manage`。密钥读写经 `utils/secrets.ts`，列表只返回脱敏值。
- 开放 MCP Server：`POST /api/mcp`（auth `PUBLIC_PATHS` 放行，自行校验 `Authorization: Bearer iotb_sk_...` 或 `X-API-Key`）按 Key `scopes` 过滤 `tools/list` 并二次校验调用，写入 `iot_ai_audit`（`username=mcp:{keyName}`）；`ai-mcp-server.service.ts` 按 Key 缓存 handler，关闭进程时 `closeAll`。
- 工具注册在 `services/ai-tool.service.ts`：只读工具直接执行，设备指令 / 属性设置 / 建规则标记 danger；MCP 工具一律 danger。Chat 在 `ai-chat.service.ts` 先检索知识库注入提示词，模型返回 tool_calls 后按风险决定直接执行或写入 `iot_ai_approval`，批准后执行并继续模型循环；每轮模型 / 工具 / 确认写入审计。
- 控制台 `/ai?tab=chat|models|agents|skills|knowledge|mcp|openmcp|audit`；模型 / MCP / API Key 密钥不回显（API Key 仅创建时明文一次），编辑留空表示保留。对话回答使用 Markdown 渲染并支持复制。`DEEPSEEK_API_KEY` 只用于首次引导创建默认模型，不写入代码或文档。

## 控制台交互约定

- 全局快捷键：`Ctrl/⌘ + K` 打开命令面板（`CommandPalette`：页面跳转、API 文档、模拟器入口），`Ctrl/⌘ + B` 折叠侧栏；折叠状态存 `localStorage: iotbase_sidebar_collapsed`。
- 窄屏（<lg）侧栏为抽屉：顶栏汉堡打开、遮罩/Esc 关闭、路由变化自动关闭；侧栏折叠仅作用于 `lg` 及以上。
- 列表深链：`/devices?status=online`、`/alarms?status=active&level=...` 初始化筛选；大盘 KPI 已接入；产品 / 设备 / 用户列表的筛选与页码同样由 URL 驱动；`/reports?range=7d|30d|month|lastMonth|custom&start=&end=&productId=` 还原报表范围。
- 历史遥测导入入口在 `/telemetry` 头部，需 `telemetry:import`；CSV 表头 `deviceId, identifier, ts, value`，前端先预览再调用 `POST /api/telemetry/import`。
- `Modal` 统一焦点管理：打开时聚焦首个输入或 `[data-autofocus]`，Tab 循环、Esc 关闭、关闭后恢复焦点；危险确认弹窗默认聚焦「取消」。
- 401 由 `lib/api.ts` 清除 Token 并派发 `iotbase:unauthorized`，`AuthProvider` 统一登出，`ProtectedRoute` 跳转登录并记录来源路径。
- 侧栏与命令面板按权限点过滤；`routePermission()` 定义路由所需权限，`AppLayout` 对无权限 URL 渲染统一 403 页。设备详情使用 `?tab=overview|telemetry|events|commands|shadow|info` 深链。
- 实时流刷新 SWR 时必须使用 `mutate(filter)`（单参数）只触发 revalidate；传 `mutate(filter, undefined, opts)` 会先把匹配缓存置为 undefined，导致设备详情/表单短暂卸载重建（输入被清空）。
- 顶栏显示实时流状态（实时 / 连接中 / 离线）；大盘包含近 7 天告警趋势与产品设备排行。窄屏隐藏设备列表的标签/最近活跃列、告警列表的规则/次数列。
- 根节点挂 `ErrorBoundary`；Toast 容器 `role=status aria-live=polite`；文档标题随路由更新为「页面 · IoTBase 控制台」。

## Git 工作流

直接在 `main` 分支提交。提交信息使用中文，`feat:` / `fix:` / `chore:` / `docs:` 前缀。按功能模块分阶段提交，不要攒成一次性大提交。
