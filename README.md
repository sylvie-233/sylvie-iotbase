# Sylvie IoTBase · 物联网基础开发平台

面向企业物联网场景的基础开发平台，参考阿里云 IoT、华为云 IoT、ThingsBoard、JetLinks 等主流平台的功能基线，按「设备接入 → 物模型 → 设备管理 → 时序数据 → 消息下发 → 规则告警 → 开放集成」的链路逐模块建设。

## 文档

| 文档 | 内容 |
| --- | --- |
| [项目使用说明](docs/项目使用说明.md) | 环境准备、启动停止、30 分钟闭环上手、控制台各模块操作、模拟器、开放 API、运维与 FAQ、二次开发指南 |
| [MQTT 设备接入协议](docs/MQTT设备接入协议.md) | 连接认证、Topic 清单、上下行报文、指令应答、Python / Node / MCU 示例、排错 |
| [功能清单](docs/物联网基础开发平台功能清单.md) ｜ [优先级清单](docs/物联网基础开发平台功能清单-优先级.md) | 对标主流平台的能力基线与 P0/P1/P2 规划 |

## 技术栈

| 层 | 选型 |
| --- | --- |
| 语言 | TypeScript（全栈） |
| Monorepo | pnpm 10 + Turborepo |
| API | Hono + `@hono/zod-openapi` + mysql2 + mqtt.js + ioredis + pino |
| 管理控制台 | React 18 + Vite + React Router + Tailwind CSS v4 + SWR + Zustand + ECharts |
| 设备模拟器 | Next.js 15 App Router + React + Tailwind CSS v4 + mqtt.js（WebSocket）+ Zustand + Motion |
| 元数据库 | MySQL 8 |
| 缓存 / 指标 | Redis 7 |
| MQTT 接入 | EMQX 5（HTTP 认证 / ACL 回调） |
| 时序存储 | TDengine 3（REST 接口） |
| 对象存储（OTA / 文件，后续） | RustFS / S3 |

## 目录结构

```
sylvie-iotbase/
├── docs/                      # 使用说明 / MQTT 协议 / 功能清单
├── scripts/                   # 本地中间件编排（docker compose）
│   ├── docker-compose.yml     # MySQL / Redis / EMQX / TDengine
│   ├── emqx/emqx.conf         # EMQX 认证与 ACL 配置
│   └── init/                  # MySQL 初始化 SQL（按模块追加）
├── iotbase-monorepo/
│   ├── apps/
│   │   ├── api/               # Hono API：业务接口 + MQTT 消费 + 规则引擎
│   │   ├── console/           # 管理控制台（设备 / 物模型 / 告警 / 大盘）
│   │   └── emulator/          # Web 设备模拟器 Device Studio（Next.js）
│   └── packages/
│       ├── types/             # 共享类型、枚举、DTO
│       ├── db/                # MySQL 连接与 schema
│       ├── cache/             # Redis / 内存缓存与限流
│       ├── mqtt/              # MQTT 客户端封装与 Topic 约定
│       ├── tsdb/              # TDengine REST 客户端
│       ├── logger/            # pino 日志
│       ├── utils/             # 通用工具函数
│       └── tsconfig/          # 共享 TS 配置
└── manage.ps1                 # Windows 运维脚本（up / down / dev / logs）
```

## 快速开始

前置：Node.js ≥ 20、pnpm ≥ 9、Docker Desktop。完整的安装、操作与排错说明见 [项目使用说明](docs/项目使用说明.md)。

```powershell
# 1. 启动中间件（MySQL 3306 / Redis 6379 / EMQX 1883·18083 / TDengine 6030·6041）
pwsh ./manage.ps1 up

# 2. 安装依赖（已配置 npmmirror 国内镜像）
cd iotbase-monorepo
pnpm install

# 3. 初始化数据库结构与种子数据
pnpm db:init

# 4. 启动 API、控制台与设备模拟器
pnpm dev            # API :3000 · 控制台 :3001 · 设备模拟器 :3002
```

API 文档：<http://localhost:3000/api/docs>；EMQX Dashboard：<http://localhost:18083>（admin / public）。

> Windows 提示：PowerShell 5.1 若遇中文日志乱码，执行 `chcp 65001`（`pnpm dev` 与 `manage.ps1` 已内置 UTF-8 处理）。MQTT 接入异常可运行 `pwsh ./scripts/diagnose-mqtt.ps1` 或 `pnpm --filter @iotbase/api diagnose:mqtt` 自检。启动顺序：EMQX 的认证回调依赖 API，若 EMQX 先启动，等 API 上线后约 15 秒会自动恢复。

默认管理员账号：`admin / Admin@123456`（首次登录后请在用户菜单中修改密码）。

## 全栈容器化（可选）

默认流程适合本地开发（热更新）。也可以把 API、控制台、模拟器一并构建进 Docker，一条命令启动；EMQX 回调经宿主机已发布端口访问 API，不受本机 Node 防火墙影响：

```powershell
pwsh ./manage.ps1 stack
# 等价：docker compose -f scripts/docker-compose.yml --profile apps up -d --build
```

- 控制台 <http://localhost:3001> · 模拟器 <http://localhost:3002> · API <http://localhost:3000>
- 首次构建需数分钟；修改代码后重新执行 `stack` 即可重建
- 容器模式没有热更新，日常开发仍建议 `manage.ps1 up` + `pnpm dev`；两种模式共用数据卷，但不要同时启动（端口冲突）

## 设备模拟器（Device Studio）

浏览器里的虚拟设备工作室：模拟电灯、风扇、空调与温湿度传感器，以真实的一机一密凭证通过 MQTT（WebSocket）接入平台，完成「属性上报 → 影子 → 指令下发 → 回执」的完整闭环，无需真实硬件。

1. 打开 <http://localhost:3002>，点击「添加虚拟设备」，使用控制台账号登录（API 经 Next 代理，无需额外 CORS 配置）。
2. 选择预设模板：自动创建「模拟·」产品、写入物模型并注册设备；也可选择已有产品按物模型自动匹配控制界面。
3. 设备每 5 秒上报属性，卡片/面板上的操作会即时生效并上报；在控制台设备详情下发服务调用或属性设置，回到模拟器即可看到指令闪烁、状态变化与回执消息。

设置里可调整 MQTT WebSocket 地址（默认 `ws://localhost:8083/mqtt`）与上报间隔；设备凭证仅保存在本机浏览器。

## 运维与交互增强

- **设备离线巡检**：在线设备心跳超过 `device.offline_threshold_minutes`（默认 5 分钟，可在系统配置调整）会被后台自动标记离线，并照常触发离线告警规则。
- **指令超时兜底**：超过 120 秒仍未应答的指令由后台补偿为 `timeout`，服务重启后也会自动补偿历史遗留指令。
- **告警通知渠道**：告警中心「通知渠道」支持通用 Webhook / 企业微信 / 钉钉 / 飞书群机器人，可分别启停与一键测试；系统配置 `alarm.webhook_url` 仍作为通用 Webhook 并行生效。
- **告警静默窗口**：规则可配置 `silence_minutes`，清除后窗口内再次触发会重新打开同一条告警，不重复建单与推送。
- **告警批量处置与趋势**：台账支持多选批量确认 / 清除，并展示近 7 天新增告警趋势与未清除级别分布。
- **复杂规则引擎**：多条件 AND/OR、条件持续 N 秒、分组/标签作用域；动作支持告警、通知渠道、HTTP、MQTT、Kafka、RabbitMQ、设备指令，并可用动作级 `when` 条件实现分支；支持规则调试与执行记录。
- **可视化规则编排（DAG 执行）**：React Flow 画布，条件节点带「满足 / 不满足」双出口，可拖拽连线实现分支、并行与汇聚；按节点执行并展示调试路径，支持重置连线与环检测。
- **规则版本与指标**：每次保存生成版本快照，可查看历史并一键回滚；指标面板展示命中次数、7 天执行趋势与动作成功/失败/跳过；支持声明式「变量转换」动作（`{{vars.key}}`）；HTTP/MQTT/Kafka/RabbitMQ 动作支持失败重试。
- **数字孪生场景**：上传房间/厂区平面图或直接绘制墙体/房间（网格/端点吸附、拖动/缩放、画布缩放），从设备库拖拽设备到平面图上，实时查看状态与遥测；支持多场景、多楼层分组切换、场景复制、绘制缩略预览、搜索、预览模式与 PNG 导出。
- **实时事件流（SSE）**：`/api/stream` 推送设备上下线、属性上报、设备事件、告警变化、指令回执与大盘快照；顶栏实时状态灯，断线自动重连，页面保留 60 秒兜底轮询。
- **可视化与移动端**：大盘新增近 7 天告警趋势与产品设备排行；窄屏自动隐藏次要表格列。
- **告警导出**：告警中心支持按当前筛选条件导出 CSV（带 BOM，Excel 直接打开，最多 5000 条）。
- **设备事件历史**：设备详情「事件」标签页可按事件类型与 24h / 7d / 30d 窗口回溯物模型事件（级别、时间、参数 JSON），数据来自 TDengine `device_event`。
- **遥测导出**：设备详情「遥测」面板支持导出当前区间原始遥测 CSV（带 BOM，最多 5000 条）。
- **权限感知导航**：侧栏与命令面板按账号权限点隐藏入口；直接访问无权限 URL 显示 403 提示页。
- **设备分组与批量操作**：按业务/区域/产线创建设备分组，列表支持分组筛选、勾选多台批量设置分组。
- **设备导入导出**：设备列表支持 CSV 导入（ProductKey / 名称 / 标签 / 分组，逐行校验）与按当前筛选条件导出 CSV。
- **模拟器预设扩展**：新增智能插座、烟雾报警器、门窗传感器、智能窗帘、空气净化器、智能门锁，共十类常用设备模板。
- **控制台快捷键**：`Ctrl / ⌘ + K` 打开快速导航（页面跳转、模拟器入口），`Ctrl / ⌘ + B` 收起/展开侧栏；窄屏时侧栏自动变为抽屉。
- **深链与可达性**：大盘指标可点击跳转（如 `/devices?status=online`）；弹窗自动聚焦、Tab 焦点循环、Esc 关闭；全局错误兜底页面。

## 设备联调

在控制台「设备管理」注册设备后，可在本地用模拟器验证 MQTT 接入与时序链路（需先 `pwsh ./manage.ps1 up` 启动 EMQX）：

```bash
cd iotbase-monorepo/apps/api
node scripts/simulate-device.mjs <productKey> <deviceId> <deviceSecret>
# 默认连接 mqtt://localhost:1883，每 5 秒上报 temperature / humidity，并响应属性设置与服务调用
```

设备在线状态、影子 `reported` 与最新遥测会随上报实时更新；历史曲线在设备详情的「最新遥测」面板中按 1h / 6h / 24h 聚合展示（写入 TDengine）。

## 模块进度

- [x] M0 工程骨架与中间件编排
- [x] M1 认证与 RBAC（用户 / 角色 / 权限点 / 审计）
- [x] M2 物模型与产品
- [x] M3 设备管理与设备影子
- [x] M4 MQTT 接入与时序数据
- [x] M5 指令下发与影子同步
- [x] M6 告警规则与告警台账
- [x] M7 监控大盘、系统配置与开放 API
- [x] M8 Web 设备模拟器（Device Studio）
- [x] M9 设备运营增强（设备分组 / 批量设置分组 / 设备 CSV 导入导出 / 事件历史与遥测导出）
- [x] M10 告警运营增强（静默窗口 / 通知渠道 / 批量处置 / 告警趋势）
- [x] M11 实时推送与可视化（SSE 事件流 / 大盘告警趋势与产品排行 / 移动端适配）
- [x] M12 复杂规则引擎（多条件 / 持续时间 / 动作编排 / 分组标签作用域 / 调试与执行记录）
- [x] M13 可视化规则编排（React Flow 画布 / 节点配置 / 布局持久化）
- [x] M14 规则版本与执行指标（版本快照/回滚 / 命中与动作统计 / 变量转换）
- [x] M15 数字孪生场景（平面图上传 / 设备拖拽 / 实时状态 / 多场景 / PNG 导出）

## 开放 API

控制台与外部系统共用同一套 REST API（`/api/*`），鉴权使用 JWT：

```bash
# 1. 登录获取 Token
curl -X POST http://localhost:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"admin","password":"Admin@123456"}'

# 2. 携带 Token 调用业务接口
curl http://localhost:3000/api/devices -H "authorization: Bearer <token>"
```

- OpenAPI JSON：`/api/openapi.json`，交互文档：`/api/docs`（Scalar，含全部接口与模型）。
- 统一响应 `{ code, message, data }`，分页 `{ list, total, page, pageSize, totalPages }`。
- 外部系统可创建独立账号与角色（仅授予所需权限点），通过同一登录接口换取 Token。
- 设备侧接入不走 REST，而是 MQTT 一机一密 + HTTP 认证回调（见 `scripts/emqx/emqx.conf`）。

## License

MIT
