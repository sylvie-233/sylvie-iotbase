# Sylvie IoTBase · 物联网基础开发平台

> 面向企业物联网场景的基础开发平台：设备接入、物模型、时序数据、指令下发、规则告警、数字孪生、AI 助手与开放 API。
> Hono API + React 管理控制台 + Next.js 设备模拟器，一套代码完成从设备到页面的闭环。
>
> 第一次使用控制台？请先阅读面向运维同事的 [客户使用说明](docs/客户使用说明.md)。

![平台概览](docs/screenshots/dashboard.png)

## 功能特性

- **设备接入**：MQTT 一机一密，EMQX HTTP 认证 / ACL 回调；浏览器模拟器通过 WebSocket 接入真实设备链路。
- **物模型与产品**：属性 / 服务 / 事件三类元素，产品密钥、发布与停用状态。
- **设备管理与影子**：生命周期、在线状态、分组、标签、CSV 导入导出、desired / reported 影子同步。
- **时序数据**：TDengine 遥测与事件历史、1h / 6h / 24h / 7d 聚合曲线、跨设备对比、CSV 导出与历史数据回填。
- **运营报表**：设备在线率与区间活跃设备、每日消息量、告警确认 / 清除时效、级别与 Top 设备排行，周报 / 月报 CSV 导出。
- **Webhook 推送**：设备上下线 / 事件 / 告警 / 指令回执 / OTA 进度订阅，HMAC 签名、失败重试、投递记录与测试消息。
- **开放 API Key**：外部系统免登录调用 REST API，支持权限范围、每分钟 / 每日配额、有效期、撤销与审计。
- **指令下发**：服务调用、属性设置、超时兜底、设备上线自动同步影子期望值。
- **规则告警**：多条件 AND/OR、持续时间、分组 / 标签作用域；DAG 分支编排；动作支持告警、通知渠道、HTTP、MQTT、Kafka、RabbitMQ、设备指令与变量转换；版本回滚、执行指标、静默窗口与收敛。
- **资源库**：设备模板、物模型部件、图片素材复用，减少重复配置。
- **固件升级（OTA）**：固件包校验、按产品或指定设备批量升级、进度跟踪、离线补发、重试、取消与回滚。
- **数字孪生**：平面图上传或直接绘制墙体 / 房间，多楼层切换、设备拖拽、告警与遥测叠加、PNG 导出、只读大屏分享。
- **AI 助手**：OpenAI 兼容模型配置、Agent / Skill、知识库 BM25 检索、MCP 客户端、开放 MCP Server（API Key）、高风险操作确认与审计。
- **实时与大盘**：SSE 推送设备上下线、属性、事件、告警与指令回执；TPS、告警趋势、产品排行与中间件健康。
- **权限与审计**：RBAC 权限点、侧栏按权限过滤、写操作审计、登录限流、登录设备会话查看与撤销。
- **可观测性**：OpenTelemetry 链路（Tempo）、Prometheus 指标、Grafana 看板与错误告警；规则动作 BullMQ 队列与限流熔断。
- **一键部署**：Docker Compose 编排 MySQL、Redis、EMQX、TDengine；可选全栈与 Kafka / RabbitMQ / 可观测性 profile。

## 页面预览

| 设备管理 | 设备详情与遥测 |
| --- | --- |
| ![设备管理](docs/screenshots/devices.png) | ![设备详情](docs/screenshots/device-detail.png) |

| 告警中心 | 规则 DAG 编排 |
| --- | --- |
| ![告警中心](docs/screenshots/alarms.png) | ![规则编排](docs/screenshots/rule-designer.png) |

| 数字孪生场景 | 场景与楼层 |
| --- | --- |
| ![数字孪生场景](docs/screenshots/scene.png) | ![场景列表](docs/screenshots/scenes.png) |

### 设备模拟器

浏览器内的 Device Studio，使用真实一机一密凭证通过 MQTT WebSocket 接入，支持十类常用设备模板：

![设备模拟器](docs/screenshots/emulator.png)

## 技术栈

- **前端**：React 18 + Vite + Tailwind CSS v4 + SWR + Zustand + ECharts；模拟器 Next.js 15
- **后端**：Hono + Zod OpenAPI + MySQL 8 + Redis 7 + EMQX 5 + TDengine 3
- **工程**：pnpm workspace + Turborepo + Docker Compose

## 快速开始

```powershell
# 1. 启动中间件（MySQL / Redis / EMQX / TDengine）
pwsh ./manage.ps1 up

# 2. 安装依赖并初始化数据库
cd iotbase-monorepo
pnpm install
pnpm db:init

# 3. 启动 API、控制台与设备模拟器
pnpm dev
```

| 入口 | 地址 |
| --- | --- |
| 管理控制台 | <http://localhost:3001> |
| 设备模拟器 | <http://localhost:3002> |
| API 文档 | <http://localhost:3000/api/docs> |
| EMQX Dashboard | <http://localhost:18083>（admin / public） |

默认管理员：`admin / Admin@123456`（首次登录后请立即修改密码）。

全栈容器化：`pwsh ./manage.ps1 stack`；可选 Kafka / RabbitMQ：`pwsh ./manage.ps1 mq`。

## 文档

| 文档 | 适合谁 | 内容 |
| --- | --- | --- |
| [客户使用说明](docs/客户使用说明.md) | 运维、值班、业务同事 | 零基础菜单说明、业务场景操作、常见问题与名词解释 |
| [项目使用说明](docs/项目使用说明.md) | 开发 / 实施 / 运维 | 环境准备、30 分钟闭环上手、控制台各模块、模拟器、部署运维与 FAQ |
| [平台能力与开发指南](docs/平台能力与开发指南.md) | 开发 / 架构 | 能力明细、技术栈、目录结构、容器化、设备联调、开放 API 与模块进度 |
| [MQTT 设备接入协议](docs/MQTT设备接入协议.md) | 设备端开发 | 认证、Topic、上下行报文、指令应答与排错 |
| [功能清单](docs/物联网基础开发平台功能清单.md) ｜ [优先级清单](docs/物联网基础开发平台功能清单-优先级.md) | 产品 / 规划 | 对标主流平台的能力基线与规划 |

API 文档：<http://localhost:3000/api/docs>（OpenAPI JSON：`/api/openapi.json`）。

## 赞助支持

如果这个项目对你有帮助，欢迎通过爱发电支持作者。可使用支付宝或微信扫码赞助：

<p align="center">
  <a href="https://ifdian.net/a/sylvie233">
    <img src="docs/afdian-Sylvie.jpg" alt="爱发电赞助二维码（支付宝 / 微信扫码）" width="240">
  </a>
</p>

爱发电主页：<https://ifdian.net/a/sylvie233>

## License

[MIT](LICENSE)
