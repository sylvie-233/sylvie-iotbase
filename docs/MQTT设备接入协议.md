# MQTT 设备接入协议

> 适用平台：Sylvie IoTBase v0.1.0 ｜ 最后更新：2026-12-05
> 面向设备端开发者：连接认证、Topic 约定、物模型报文、下行指令与应答、示例代码与排错。

设备通过 EMQX 接入平台，平台在 EMQX 的认证与 ACL 回调中校验设备身份与主题权限。所有业务报文使用 JSON UTF-8 编码，Topic 采用「阿里云 IoT 物模型」风格。

---

## 目录

1. [连接参数](#1-连接参数)
2. [认证与授权](#2-认证与授权)
3. [Topic 清单](#3-topic-清单)
4. [报文通用约定](#4-报文通用约定)
5. [上行报文](#5-上行报文)
6. [下行报文](#6-下行报文)
7. [设备生命周期与在线状态](#7-设备生命周期与在线状态)
8. [物模型一致性](#8-物模型一致性)
9. [可靠性与重试](#9-可靠性与重试)
10. [示例代码](#10-示例代码)
11. [调试与排错](#11-调试与排错)
12. [附录：字段与限制速查](#12-附录字段与限制速查)

---

## 1. 连接参数

| 参数 | 值 |
| --- | --- |
| Broker（TCP） | `mqtt://localhost:1883` |
| Broker（WebSocket） | `ws://localhost:8083/mqtt`（浏览器/小程序推荐） |
| clientId | **必须等于设备 DeviceId**（16 位十六进制） |
| username | **产品 ProductKey** |
| password | **设备 DeviceSecret** |
| 协议版本 | MQTT 3.1.1（推荐）或 5.0 |
| Clean Session | `true`（设备断线重连后需重新订阅） |
| Keep Alive | 30 ~ 120 秒 |
| QoS | 上报与应答建议 QoS 1 |
| TLS | 本地开发默认未开启；生产建议在 EMQX 增加 8883 / 8084 的 TLS、WSS 监听 |

三元组在控制台「设备管理 → 注册设备 / 重置密钥」时**只返回一次**，请妥善保存。clientId 与 username 必须成对匹配同一台设备，否则会被 ACL 拒绝。

---

## 2. 认证与授权

### 2.1 认证流程

1. 设备发起 CONNECT，携带 clientId / username / password。
2. EMQX 调用平台 `POST /internal/emqx/auth`（带 `x-emqx-token` 回调令牌）。
3. 平台校验：
   - 服务账号（平台内部）直接放行；
   - 设备：clientId 查设备、密码与 `secret_hash`（sha256）比对、username 与设备所属产品一致、产品未停用、设备未停用。
4. 返回 `{ "result": "allow" }` 或 `{ "result": "deny", "reason": "..." }`。**平台始终返回 HTTP 200**，EMQX 5.9 以响应体 `result` 判定（4xx 会被视为 ignore）。

认证失败常见原因：

| 现象 | 原因 |
| --- | --- |
| 无法连接，Not authorized | clientId/username/password 不匹配；密钥已重置；产品/设备被停用 |
| 连接被立即断开 | ACL 拒绝订阅/发布（Topic 不在自己前缀下） |
| 间歇性失败 | 回调 API 不可达（检查 API 是否运行、`host.docker.internal` 是否可解析、回调令牌是否一致） |

### 2.2 Topic 授权

设备只允许访问：

```
iot/{自己的 productKey}/{自己的 deviceId}/thing/...
```

即：发布与订阅都必须以 `iot/{username}/{clientid}/thing/` 开头；`$SYS`、`$share` 等系统主题一律拒绝。平台服务账号为超级用户，不受此限制。

---

## 3. Topic 清单

记：

```
PK = productKey
DN = deviceId
BASE = iot/{PK}/{DN}/thing
```

| 方向 | Topic | 说明 |
| --- | --- | --- |
| 上行 | `BASE/property/post` | 上报属性（遥测） |
| 上行 | `BASE/event/{eventId}/post` | 上报事件 |
| 上行 | `BASE/property/set_reply` | 回应平台属性设置 |
| 上行 | `BASE/service/{serviceId}/reply` | 回应平台服务调用 |
| 下行 | `BASE/property/set` | 平台设置属性（期望值） |
| 下行 | `BASE/service/{serviceId}/call` | 平台调用服务 |
| 下行 | `BASE/ota/upgrade` | OTA 固件升级通知 |
| 上行 | `BASE/ota/progress` | OTA 升级进度上报 |
| 下行（可选） | `BASE/property/post/reply` | 平台对属性上报的应答（当前平台不发布，预留） |

建议设备连接后订阅：

```
BASE/property/set
BASE/service/+/call
BASE/ota/upgrade
```

`eventId` / `serviceId` 必须与物模型中的标识符完全一致（大小写敏感），规则为 `^[a-zA-Z][a-zA-Z0-9_]*$`，最长 64 字符。

---

## 4. 报文通用约定

- JSON UTF-8 对象；非对象（数组、纯文本）会被忽略。
- 通用信封字段（均可选，但建议携带）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 消息/请求唯一标识。下行指令会带 `id`，**设备应答必须原样回传** |
| `version` | string | 协议版本，建议 `"1.0"` |
| `params` | object | 业务数据 |
| `ts` | number / string | 设备时间戳。毫秒或秒（10 位自动按秒处理）或 ISO 字符串；与服务器时间相差超过 ±7 天时以服务器时间为准 |

- 数字/布尔/字符串按物模型数据类型转换；`null` / `undefined` 的属性值会被跳过。
- 单条报文建议 < 4 KB；平台对超长字符串会截断（见附录）。
- 属性上报可以一次性携带多个属性，平台按属性分别写入时序。

---

## 5. 上行报文

### 5.1 属性上报

Topic：`BASE/property/post`

推荐格式（信封 + params）：

```json
{
  "id": "report-1765000000000",
  "version": "1.0",
  "params": {
    "temperature": 26.5,
    "humidity": 58
  },
  "ts": 1765000000000
}
```

平台同时兼容扁平格式（除 `id/version/params/ts/method` 外的字段视为属性）：

```json
{ "temperature": 26.5, "humidity": 58 }
```

行为：

1. 按物模型找到属性数据类型，写入 TDengine 子表 `t_{deviceId}_{identifier}`。物模型已定义属性时，**未在物模型中声明的标识符会被丢弃**并在 API 日志记录告警（避免拼写错误产生垃圾时序表/影子字段）；物模型为空时按值推断类型写入。
2. 合并进设备影子 `reported`（仅上述被接受的属性）。
3. 更新设备最后活跃时间；未在线则标记在线。
4. 累计消息计数（大盘「今日消息 / TPS」）。
5. 触发阈值告警规则评估（可在告警中心看到结果）。

示例（`mosquitto_pub`）：

```bash
mosquitto_pub -h localhost -p 1883 \
  -i "<deviceId>" -u "<productKey>" -P "<deviceSecret>" -q 1 \
  -t "iot/<productKey>/<deviceId>/thing/property/post" \
  -m '{"id":"m1","params":{"temperature":26.5,"humidity":58},"ts":1765000000000}'
```

支持的值类型：

| dataType | 示例 | 说明 |
| --- | --- | --- |
| int / float / double | `26.5` | 非数字会被忽略 |
| bool | `true` / `false` / `1` / `0` / `"true"` | 存 1/0 |
| text | `"online"` | 截断到 256 字符 |
| date | `"2026-12-05T10:00:00+08:00"` 或毫秒时间戳 | 以本地时间字符串存储 |
| struct / array | `{"a":1}` / `[1,2]` | JSON 序列化后存储（截断 512 字符） |

### 5.2 事件上报

Topic：`BASE/event/{eventId}/post`

```json
{
  "id": "evt-1",
  "version": "1.0",
  "params": { "temperature": 92.3 },
  "ts": 1765000000000
}
```

- 事件级别取物模型定义（info / warn / error），未定义时按 `info`。
- 写入 TDengine `device_event`，并触发「事件告警」规则（可配置级别过滤）。
- 同样会更新设备在线状态与消息计数。

### 5.3 属性设置应答

平台下发 `BASE/property/set` 后，设备应执行设置并应答：

Topic：`BASE/property/set_reply`

```json
{
  "id": "<下行报文中的 id，必须原样回传>",
  "code": 200,
  "data": { "report_interval": 60 }
}
```

- `code` 为 `0` 或 `200` 视为成功，其他值记为失败（错误信息取 `data`）。
- 成功且 `data` 为对象时，平台会把 `data` 合并进影子 `reported`。
- 未在 15 秒内应答会被标记 `timeout`；后台任务还会补偿超过 120 秒的历史指令。

### 5.4 服务应答

平台调用 `BASE/service/{serviceId}/call` 后：

Topic：`BASE/service/{serviceId}/reply`

```json
{
  "id": "<下行报文中的 id>",
  "code": 200,
  "data": { "ok": true, "serviceId": "reboot" }
}
```

- 同步服务建议快速应答；异步服务也应在超时前应答（可先应答受理、结果另发事件）。
- `code=0/200` 成功，其余失败。
- 应答后平台会再触发一次属性上报节奏内的状态同步（非必需）。

---

### 5.5 OTA 升级进度

Topic：`BASE/ota/progress`

设备收到 `ota/upgrade` 后，在下载、安装与完成时上报进度：

```json
{
  "taskId": 12,
  "taskDeviceId": 34,
  "status": "downloading",
  "progress": 45,
  "version": "1.2.0",
  "error": null,
  "ts": 1765000000000
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `taskId` | 是 | 升级任务 ID（来自下行通知） |
| `taskDeviceId` | 推荐 | 任务设备明细 ID，便于平台精确定位 |
| `status` | 是 | `downloading` / `installing` / `success` / `failed` |
| `progress` | 否 | 0-100；`success` 时平台自动记为 100 |
| `version` | 否 | 目标固件版本，便于排查 |
| `error` | `failed` 时必填 | 失败原因，平台截断保存 500 字符 |

- 平台按 `taskId + 设备` 匹配任务明细；`success` 会把设备固件版本更新为目标版本。
- 长时间无进度（默认 30 分钟）会被后台标记为 `timeout`，可在控制台重试。

---

## 6. 下行报文

平台通过 QoS 1 发布，报文体如下。

### 6.1 属性设置（期望值）

Topic：`BASE/property/set`

```json
{
  "id": "abc123",
  "method": "thing.property.set",
  "version": "1.0",
  "params": { "report_interval": 60 },
  "ts": 1765000000000
}
```

- `params` 是本次要设置的属性集合；设备应更新本地状态并应答 `property/set_reply`。
- 平台会按物模型校验 `params`：未定义的属性或 `accessMode=r` 的只读属性会被拒绝（HTTP 400），不会写入影子。
- 设备离线时平台只保存影子 `desired`；设备上线（连接成功或首次上行）后平台会自动下发一次完整的 `desired`。

### 6.2 服务调用

Topic：`BASE/service/{serviceId}/call`

```json
{
  "id": "def456",
  "method": "thing.service.set_interval",
  "version": "1.0",
  "params": { "interval": 30 },
  "ts": 1765000000000
}
```

- `method` 为 `thing.service.{serviceId}`，`params` 按物模型入参定义。
- 设备执行后发布 `service/{serviceId}/reply`，回传同一个 `id`。

> 注意：平台只会向**在线**设备下发服务调用；设备离线时调用会直接返回 4090。属性设置允许离线保存期望值。

### 6.3 OTA 固件升级

Topic：`BASE/ota/upgrade`

```json
{
  "id": "ota-12-34",
  "taskId": 12,
  "taskDeviceId": 34,
  "version": "1.2.0",
  "title": "温湿度传感器固件",
  "fileName": "sensor-1.2.0.bin",
  "size": 524288,
  "checksum": "9f2c…（SHA-256 hex）",
  "url": "http://localhost:3000/api/ota/firmwares/3/download?expires=1765086400&signature=…",
  "previousVersion": "1.1.0",
  "rollback": false,
  "ts": 1765000000000
}
```

- 设备使用 HTTP GET 下载 `url`；URL 带签名与有效期（默认 24 小时），无需平台 JWT。
- 下载后应校验 `size` 与 `checksum`（SHA-256），校验通过再刷写；失败时上报 `failed` 并带上 `error`。
- `rollback=true` 表示这是回滚任务；`previousVersion` 为升级前版本，可用于本地记录。
- 任务只对在线设备立即发布；离线设备在下次上线（连接成功事件或首次上行）后自动补发。

> 设备模拟器会自动模拟下载 / 安装阶段并上报进度，便于联调控制台任务面板。

---

## 7. 设备生命周期与在线状态

| 状态 | 触发 |
| --- | --- |
| `inactive` | 设备注册后尚未连接/上报 |
| `online` | EMQX 连接成功事件，或首次收到该设备上行消息 |
| `offline` | EMQX 断开事件；或心跳巡检发现最后活跃超过 `device.offline_threshold_minutes`（默认 5 分钟） |
| `disabled` | 管理端停用；认证直接拒绝，不能发布/订阅 |

- 设备每次上报都会刷新 `last_seen_at`；建议上报周期小于离线阈值（默认 5 分钟）。
- 平台默认按设备 `rate.device_tps`（100 条/秒）与产品 `rate.product_tps`（1000 条/秒）做固定窗口限流，超限消息会被直接丢弃并计入指标；需要更高吞吐时在控制台「系统配置 → 限流与熔断」调整。QoS 1 的 PUBACK 仍由 Broker 返回，但平台不会处理被丢弃的消息。
- 重置密钥后，新连接必须使用新密钥；已建立的长连接不会被主动断开，需设备重连或被 EMQX 踢下线后才会按新密钥校验（生产环境建议通过 EMQX 管理 API 主动踢掉旧 clientId）。
- 产品停用后新连接被拒绝；已连接设备在下次认证/重连时失效。

---

## 8. 物模型一致性

- 属性 / 服务 / 事件标识符必须与产品物模型一致（区分大小写）。物模型已定义属性时，未声明的属性上报会被丢弃（仅记录日志并刷新最后活跃时间）；物模型为空时平台按值推断类型写入，但不会出现在「最新遥测」的物模型列表中。
- 平台对 API 下发的属性设置做同样的物模型校验：仅接受已定义且 `accessMode=rw` 的属性。
- 数据类型以物模型为准：例如物模型为 `int`，上报 `26.9` 会被截断为 `26`；物模型为 `bool`，字符串 `"true"` 会被识别。
- 单位不会随报文传输，平台按物模型 `specs.unit` 展示。
- 修改物模型（增删属性）不需要设备重连，但设备应按新标识符上报。

---

## 9. 可靠性与重试

- **至少一次**：MQTT QoS 1 可能重复投递，平台不做去重；业务侧如需严格幂等，请用 `id` 自行去重。
- **应答必回**：下行指令依赖应答更新状态，`id` 必须原样回传；不要使用新的 id。
- **超时策略**：单条指令 15 秒内未应答标记 `timeout`；服务重启/丢失定时器时由后台补偿（默认 120 秒）。
- **断线重连**：MQTT 客户端应开启自动重连（指数退避），重连后重新订阅下行 Topic；平台会在设备重新上线后同步影子 `desired`。
- **时钟**：设备时间偏差超过 ±7 天会被服务器时间替换；建议设备启动时 NTP 校时。

---

## 10. 示例代码

### 10.1 Node.js（mqtt.js）

```js
import mqtt from 'mqtt';

const PRODUCT_KEY = process.env.PRODUCT_KEY;
const DEVICE_ID = process.env.DEVICE_ID;
const DEVICE_SECRET = process.env.DEVICE_SECRET;
const BASE = `iot/${PRODUCT_KEY}/${DEVICE_ID}/thing`;

const client = mqtt.connect('mqtt://localhost:1883', {
  clientId: DEVICE_ID,
  username: PRODUCT_KEY,
  password: DEVICE_SECRET,
  clean: true,
  keepalive: 60,
  reconnectPeriod: 3000,
});

client.on('connect', () => {
  console.log('connected');
  client.subscribe([`${BASE}/property/set`, `${BASE}/service/+/call`], { qos: 1 });

  setInterval(() => {
    client.publish(
      `${BASE}/property/post`,
      JSON.stringify({
        id: `report-${Date.now()}`,
        version: '1.0',
        params: { temperature: 25.3 + Math.random(), humidity: 55 },
        ts: Date.now(),
      }),
      { qos: 1 },
    );
  }, 5000);
});

client.on('message', (topic, payload) => {
  const body = JSON.parse(payload.toString());

  if (topic === `${BASE}/property/set`) {
    const params = body.params ?? {};
    // TODO: 应用期望值到本地状态
    client.publish(
      `${BASE}/property/set_reply`,
      JSON.stringify({ id: body.id, code: 200, data: params }),
      { qos: 1 },
    );
    return;
  }

  const match = /\/service\/([^/]+)\/call$/.exec(topic);
  if (match) {
    const serviceId = match[1];
    // TODO: 执行服务
    client.publish(
      `${BASE}/service/${serviceId}/reply`,
      JSON.stringify({ id: body.id, code: 200, data: { ok: true, serviceId } }),
      { qos: 1 },
    );
  }
});

client.on('error', (error) => console.error('mqtt error', error.message));
```

### 10.2 Python（paho-mqtt）

```python
import json
import time
import paho.mqtt.client as mqtt

PRODUCT_KEY = "YOUR_PRODUCT_KEY"
DEVICE_ID = "YOUR_DEVICE_ID"
DEVICE_SECRET = "YOUR_DEVICE_SECRET"
BASE = f"iot/{PRODUCT_KEY}/{DEVICE_ID}/thing"

def on_connect(client, userdata, flags, reason_code, properties=None):
    print("connected", reason_code)
    client.subscribe([(f"{BASE}/property/set", 1), (f"{BASE}/service/+/call", 1)])

def on_message(client, userdata, msg):
    body = json.loads(msg.payload.decode())
    if msg.topic == f"{BASE}/property/set":
        params = body.get("params", {})
        client.publish(f"{BASE}/property/set_reply",
                       json.dumps({"id": body.get("id"), "code": 200, "data": params}), qos=1)
        return
    if "/thing/service/" in msg.topic and msg.topic.endswith("/call"):
        service_id = msg.topic.split("/thing/service/")[1].rsplit("/", 1)[0]
        client.publish(f"{BASE}/service/{service_id}/reply",
                       json.dumps({"id": body.get("id"), "code": 200,
                                   "data": {"ok": True, "serviceId": service_id}}), qos=1)

client = mqtt.Client(client_id=DEVICE_ID, clean_session=True)
client.username_pw_set(PRODUCT_KEY, DEVICE_SECRET)
client.on_connect = on_connect
client.on_message = on_message
client.reconnect_delay_set(min_delay=1, max_delay=30)
client.connect("localhost", 1883, keepalive=60)
client.loop_start()

try:
    while True:
        client.publish(f"{BASE}/property/post", json.dumps({
            "id": f"report-{int(time.time())}",
            "version": "1.0",
            "params": {"temperature": 25.3, "humidity": 55},
            "ts": int(time.time() * 1000),
        }), qos=1)
        time.sleep(5)
finally:
    client.loop_stop()
    client.disconnect()
```

### 10.3 MCU（C 伪代码要点）

- 固定缓冲区：Topic < 128 字节，报文 < 512 字节；使用 `snprintf` 拼接 JSON，避免动态内存。
- clientId/username/password 从出厂配置读取；预留「重置密钥后更新配置」的串口/蓝牙通道。
- 启动后 NTP 校时（`ts` 支持毫秒时间戳）；无 RTC 时省略 `ts`，由服务器时间兜底。
- 订阅 `BASE/property/set` 与 `BASE/service/+/call`；收到后立即回 `reply`（同样用固定模板回传 `id`）。
- 断线重连采用指数退避（1s → 2s → 4s … 最大 30s），重连成功后重新订阅。
- 生产启用 TLS（8883）与设备证书时，按 EMQX 部署方式配置根证书与 SNI。

---

## 11. 调试与排错

| 工具 | 用途 |
| --- | --- |
| `mosquitto_sub` | 订阅 `iot/+/+/thing/#` 观察全部上行（需服务账号或对应 ACL） |
| `mosquitto_pub` | 模拟上报 / 观察下行（`-i <deviceId> -u <productKey> -P <secret>`） |
| EMQX Dashboard（18083） | 查看在线客户端、订阅列表、消息速率、断开原因 |
| 设备模拟器（3002） | 可视化验证上报、属性设置、服务调用与回执 |
| 控制台设备详情 | 影子、最新遥测、指令记录、消息日志 |
| API `/api/health` | 检查平台侧 MySQL / Redis / TDengine / MQTT 是否正常 |
| `pnpm --filter @iotbase/api diagnose:mqtt` | 平台侧自检：API 健康、EMQX 认证回调、服务账号 Broker 连接 |

常见问题定位：

| 现象 | 排查 |
| --- | --- |
| 连接被拒 | 三元组是否匹配；产品/设备是否停用；API 回调是否可达；`x-emqx-token` 是否一致 |
| 上报无数据 | 设备是否在线；Topic 是否以 `iot/{pk}/{dn}/thing/` 开头；标识符是否与物模型一致；TDengine 是否可用 |
| 收不到下行 | 是否订阅 `property/set` 与 `service/+/call`；ACL 是否拒绝；是否在连接后重新订阅（Clean Session） |
| 指令 timeout | 是否回传同一个 `id`；`code` 是否为 0/200；是否在 15 秒内应答 |
| 影子与设备不一致 | 设备应以上报/应答更新 `reported`；离线期望值在设备上线时自动下发 |
| 重复数据 | QoS 1 重复投递属正常，业务按 `id` 幂等处理 |

---

## 12. 附录：字段与限制速查

| 项 | 限制 / 说明 |
| --- | --- |
| Topic 总长度 | ≤ 512 字符 |
| 标识符（属性/服务/事件） | `^[a-zA-Z][a-zA-Z0-9_]*$`，≤ 64 字符 |
| productKey | 8~32 位大写字母或数字 |
| deviceId | 16 位十六进制（平台生成） |
| 属性文本值 | TDengine 存储截断 256 字符 |
| 结构体/数组序列化 | 截断 512 字符 |
| 事件 payload | 截断 2048 字符 |
| 时间戳容忍偏差 | ±7 天（超出用服务器时间） |
| 指令即时超时 | 15 秒 |
| 指令后台补偿 | 默认 120 秒（`COMMAND_SWEEP_TIMEOUT_SEC`） |
| 离线判定 | 默认 5 分钟（系统配置 `device.offline_threshold_minutes`） |
| 单次属性上报属性数 | 建议 ≤ 50 个 |
| 报文编码 | JSON UTF-8 对象 |

---

更多平台操作（产品、物模型、告警、大盘、开放 API）见 [项目使用说明](./项目使用说明.md)。
