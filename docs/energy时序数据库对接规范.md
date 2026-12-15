# energy 时序数据库对接规范

> 文档版本：v0.2（2026-12-15）
> 性质：**开发商 A（物联网平台）与开发商 B（energy）之间的数据契约**，双方按本文档约定执行
> 适用范围：energy 通过 TDengine 获取表计读数、瞬时速率/电压/电流（首期电介质，水/气预留）
> 关联文档：`energy应用功能清单.md`、`energy应用功能设计.md`、`energy应用数据库设计.sql`、`monitor时序数据库对接规范.md`（同源姊妹规范，超级表结构一致）

## 变更记录

| 版本 | 日期 | 变更内容 | 确认方 |
|---|---|---|---|
| v0.1 | 2026-12-15 | 初稿：基于平台当前实现整理，待双方评审冻结 | 待确认 |
| v0.2 | 2026-12-15 | 多介质化：identifier 字典按介质分组，product_key 按介质约定（电 meter/水 water 预留/气 gas 预留）；energy 侧属性消费方式改为 attribute_map 映射表（biz_role 业务角色解析），对平台侧写入行为无影响 | 待确认 |

## 1. 总则

1. TDengine 中与 energy 相关的时序数据**由平台独家写入**，energy **只读**，任何情况下不写入、不建表、不修改结构。
2. 平台保证表结构与本文档一致；任何变更必须提前书面通知 energy 并升版本号（见 §8）。
3. energy 属性集合固定且极少（§4.3），以代码常量落库本规范约定；如后续引入映射表，规范变更重新导入即可。

## 2. 库与超级表结构（与 monitor 规范 §2 完全一致，待平台侧确认冻结）

> 库名由平台部署配置决定：**待平台侧提供**（下文以 `{db}` 占位）。

### 2.1 遥测超级表 `telemetry`（样例数据见附录 A）

```sql
CREATE STABLE IF NOT EXISTS {db}.telemetry (
  ts        TIMESTAMP,      -- 时间戳（毫秒精度，见 §3.4）
  val       DOUBLE,         -- 数值型属性值；energy 全部属性均为数值类，str_value 恒为 NULL
  str_value NCHAR(256)      -- 字符串型属性值（energy 暂不使用）
) TAGS (
  device_id   NCHAR(32),    -- 平台设备ID = energy 电表 meter.platform_device_id
  product_key NCHAR(32),    -- 产品标识（如 meter），双方约定，见 §4.2
  identifier  NCHAR(64),    -- 物模型属性标识，双方约定，见 §4.3
  data_type   NCHAR(16)     -- 属性数据类型标记（numeric/string）
);
```

### 2.2 事件超级表 `device_event`（energy 首期基本不用，保留通道）

```sql
CREATE STABLE IF NOT EXISTS {db}.device_event (
  ts      TIMESTAMP,
  payload NCHAR(2048)
) TAGS (
  device_id   NCHAR(32),
  product_key NCHAR(32),
  event_id    NCHAR(64),
  level       NCHAR(16)
);
```

- 电表为哑设备、不自报故障，energy 四类告警全部自行判定（§6），首期不依赖 `device_event`。
- 若网关/电表将来支持异常事件上报（如接线盒开盖、反接、停走），事件规范按 monitor 规范 §6 同构扩展，届时升版本补充。

### 2.3 子表命名规则（energy 不需要直接依赖）

| 类型 | 规则 | 示例 |
|---|---|---|
| 遥测子表 | `t_{device_id截断24}_{identifier截40}`（小写，非法字符替换） | `t_mtr501_energy_total` |

energy 查询一律走**超级表 + tag 过滤**，不直接依赖子表名。

## 3. 数据写入规则（平台职责）

### 3.1 列选择规则

energy 首期属性全部为数值类，写 `val` 列，`data_type=numeric`，`str_value` 恒为 NULL。struct/array 规则同 monitor 规范 §3.1（本期不涉及）。

### 3.2 幂等与重复写入承诺（重要）

与 monitor 规范 §3.2 相同：同一条报文重复消费/重试时，ts 与内容保持稳定；energy 侧按业务幂等设计（冻结表唯一索引等），重复行不影响结果，平台无需特殊处理。

### 3.3 乱序与设备时钟偏差

同 monitor 规范 §3.3：与服务器时间偏差超 7 天的报文按服务器当前时间落库。energy 的冻结取数按 `LAST(val) WHERE ts <= 截止时点` 语义取数，**不假设 ts 严格等于电表抄表时刻**。

### 3.4 时间戳格式

库内 TIMESTAMP 毫秒精度，SQL 交互用 `yyyy-MM-dd HH:mm:ss.SSS` 字符串；energy 入库（MySQL）前统一转本地时区 DATETIME。

### 3.5 截断限制

同 monitor 规范 §3.5。tag 长度约束：device_id ≤32、product_key ≤32、identifier ≤64，双方约定 ID 时即遵守。

### 3.6 变比与读数口径（energy 特有，重要）

- **平台落库为表计原始表码（未乘变比）**：网关抄到的 DL/T645 电能寄存器值原样写入 `energy_total`。变比换算由 energy 按 `meter.multiplier`（CT/PT 合成倍率）完成：`实际电量 = 表码差 × multiplier`。**该归属待平台侧确认**——若网关已换算，须书面说明并保证口径一致。
- `energy_total` 为**累计正向有功电能表码，单位 kWh，业务上应单调递增**；换表、清零、变比调整会破坏连续性，平台须按 §4.4 书面通知（energy 冻结算法遇表码回落一律转人工，不做自动取模）。
- `power` 单位 kW（有功功率）、`voltage` 单位 V、`current` 单位 A，均为瞬时值。

## 4. ID 与字典约定（双方共同）

### 4.0 术语对照

| 平台侧术语 | energy 侧术语 | 关系 | 说明 |
|---|---|---|---|
| 设备（device） | 表计（meter，电/水/气） | 1:1 | 与 monitor 的"设备=采集点"不同：energy 每块表即一台平台设备，**无采集点中间层**（多测量点场景见下方说明） |
| 设备ID（tag `device_id`） | `meter.platform_device_id` | 值相同 | 唯一索引保证一一对应，原样用作查询条件 |
| 产品（product） | product_key | 1:1 | **按介质一个**：电 `meter`（首期）、水 `water`（预留）、气 `gas`（预留），见 §4.2 |
| 物模型属性（identifier） | attribute_map.identifier | 值相同 | 字典按介质分组见 §4.3；energy 侧运行时形式为映射表（功能设计 §2.2） |
| 房间/回路 | room / public_circuit | 1:1（经 meter 绑定） | 平台**没有**房间概念，业务聚合仅存在于 energy |

> **多点位说明**：平台不存在"一台设备多个测量点"的概念。三相表分相数据（A/B/C 相电压电流）是**同一设备下的多个 identifier**，不是多台设备；一个房间绑多块表（分路计费）则是**多台平台设备**，energy 侧按多块 meter 处理，各自独立冻结与告警（首期约束一房一表，见功能设计 §2.3）。

### 4.1 一层 ID 模型

```
energy 电表 meter_id（业务主键） + meter.platform_device_id + product_key
   └── 属性 identifier                     ← 对应 TDengine tag identifier
```

### 4.2 product_key 约定

- **按介质一个产品**：电 `meter`（首期）、水 `water`（预留）、气 `gas`（预留）；同介质内的品牌/型号差异共用同一产品，由物模型属性集（energy 侧 attribute_map 差异化配置）表达。
- 每类产品一个物模型，平台侧新增介质属纯配置操作（建产品 + 物模型 + 设备凭证），energy 侧新增 attribute_map 字典导入，双方代码零改动。

### 4.3 identifier 字典（按介质分组；首期清单 = 电介质，逐字冻结）

**电介质（product_key=meter，首期）**：

| identifier | 类型 | 单位 | biz_role | 说明 |
|---|---|---|---|---|
| energy_total | numeric | kWh | total | **累计正向有功电能表码**（冻结差值的核心，计费唯一依据），单调递增 |
| power | numeric | kW | rate | 有功功率瞬时值（瞬时超限告警/实时总览） |
| voltage | numeric | V | NULL（纯展示） | 电压瞬时值（单相表=相电压，三相表默认 A 相） |
| current | numeric | A | NULL（纯展示） | 电流瞬时值（三相表默认 A 相） |

- `biz_role` 为 energy 侧 `attribute_map` 的业务角色（total=冻结/计费绑定，rate=瞬时超限告警绑定，NULL=纯展示），非 TDengine 字段，energy 侧自行维护；平台侧只需保证 identifier 与类型/单位一致。

**水介质（product_key=water，预留草案，接入前另行冻结）**：

| identifier（草案） | 类型 | 单位 | biz_role | 说明 |
|---|---|---|---|---|
| water_total | numeric | m³ | total | 累计正向流量表码，冻结/计费依据 |
| flow_rate | numeric | m³/h | rate | 瞬时流量（超流量告警） |

> 水表协议常见 CJ/T 188-2012 或 Modbus-RTU；正式字典待水表接入前双方书面冻结并升版。

**通用规则**：

- 每介质字典**逐字冻结**；扩展流程：新属性 → 平台书面提供 identifier/类型/单位 → energy 更新 attribute_map（按字典导入）→ 生效。
- **identifier 改名属结构性变更**（会导致 energy 查询静默返回空），按 §8 提前 ≥10 个工作日书面通知；energy 侧 attribute_map.contract_version 与 sys_config `contract.version` 比对留痕。
- 三相表扩展（P2 预留）：`voltage_a/b/c`、`current_a/b/c` 或 `voltageUnbalance`，需平台侧物模型补充，见 §9 待确认。

### 4.4 读数连续性约定（energy 特有，重要）

energy 计费依赖 `energy_total` 表码连续性，以下情况平台须**提前或即时书面通知**（内容：涉及表号/设备ID、发生时点、新旧表码或变比）：

| 事件 | 影响 |
|---|---|
| 换表 | 表码回落/跳变，冻结算法转人工修正 |
| 表码清零（到达量程回绕、人工清零） | 同上 |
| 变比调整（CT/PT 更换） | 调整日前后的表码差不能跨日直接相减 |
| 网关更换/重配（从站地址变化） | 可能造成缺数或 device_id 映射变化 |

### 4.5 事件 level 取值

`info` / `warning` / `critical`（同 monitor 规范 §4.4）。首期不使用，保留约定。

## 5. energy 查询规范（只读）

### 5.1 实时快照（监测/告警轮询，建议间隔 30s）

```sql
SELECT LAST_ROW(ts), device_id, identifier, val
FROM {db}.telemetry
WHERE product_key = 'meter'
GROUP BY device_id, identifier;
```

一次查询返回全部电表全部属性的最近值，energy 按用途消费：`power` → 实时功率/大负荷判定；`last_row(ts)` → 在线/离线判定（> 2×report_cycle_sec 即离线）。

> **多产品扩展注记**：本模板按单一 product_key 过滤。后续引入第二类计量产品（如分相多功能表单独建 product_key，或水表/气表）时，改为**按 energy 台账启用电表的 device_id 清单过滤**（`WHERE device_id IN (...)`，同 §5.3 事件模板风格），以台账为准不依赖产品枚举。

### 5.2 日冻结取数（时间窗 LAST，每日冻结任务执行）

```sql
-- 截止表码：前一日末（含）之前该表的最后一条表码
SELECT LAST(val), LAST(ts) AS reading_ts
FROM {db}.telemetry
WHERE device_id = '{device_id}' AND identifier = 'energy_total'
  AND ts <= '{前日 23:59:59.999}';

-- 起始表码：前前日末之前（即前一日 00:00 前的最后表码），同一模板替换截止时点
```

- `usage_kwh = (end_reading - start_reading) × meter.multiplier`。
- 该时段完全无数据时降级：取可得区间最近读数，冻结记录标注"缺数"；`end < start`（表码回落）不自动取差值，转人工修正（见功能设计 M4）。

### 5.3 历史曲线（功率/电压/电流时间窗聚合）

```sql
SELECT _wstart AS ts, AVG(val) AS val
FROM {db}.telemetry
WHERE device_id = '{device_id}' AND identifier = '{identifier}'
  AND ts >= '{start}' AND ts <= '{end}'
INTERVAL(5m);          -- 粒度 5m/1h/1d，聚合 AVG/MAX/MIN
```

energy 的电量历史**不走时序积分**，一律用冻结表聚合（口径可追溯）；本模板仅用于功率曲线等分析展示。

### 5.4 只读约束

- 平台为 energy 开**只读账号**，仅授予 `{db}` 的 SELECT 权限；账号与网络白名单由平台提供（**待平台侧提供开通方式**）。
- energy 不得执行任何 DDL/DML；连接串仅存服务端配置。

## 6. 告警数据规范

### 6.1 告警类型与数据分布（与 monitor 的核心差异：全部自算）

| 类型 | 判定方 | 判定依据 | 数据位置 |
|---|---|---|---|
| 瞬时超限（电:大负荷 水:超流量） | energy | biz_role=rate 属性 LAST_ROW > 阈值持续 sustain_min 分钟 | energy 自有库 |
| 表计离线 | energy | LAST_ROW(ts) 超 2×report_cycle_sec | energy 自有库 |
| 用量突变 | energy | 当日冻结用量 vs 前 7 日日均偏离超阈值且超绝对量下限 | energy 自有库（冻结数据） |
| 损耗超限（电:线损 水:产销差） | energy | 平衡校验损耗率连续超阈值 | energy 自有库（冻结数据） |
| 设备自报报警 | — | **无**（表计哑设备，首期无 device_event 依赖） | — |
| 平台规则引擎告警 | 平台 | 写平台自有 MySQL，不进 TDengine，energy 不可见 | — |

### 6.2 告警判定的取数口径

- 瞬时超限：告警判定所用 identifier 经 `attribute_map WHERE meter_id=? AND biz_role='rate'` 解析（电=power、水=flow_rate）；轮询快照（§5.1）中该属性连续 `sustain_min` 分钟超阈值（连续 N 个轮询周期满足），恢复到阈值以下持续同等时间视为解除（回差防抖思路，同 monitor hysteresis）。
- 离线：`last_row(ts)` 距今 > 2×report_cycle_sec；重新收到数据自动恢复并关闭告警（action=4 自动恢复）。
- 用量突变：基于冻结表，`abs(当日用量 - 前7日日均) / 前7日日均 > threshold%` 且 `当日用量 > floor_qty`（双条件防小用量误报）。
- 损耗：基于 balance_check 日频结果。

### 6.3 去重与静默

- **去重键**（`alarm.dedup_key` 唯一索引兜底）：大负荷 `meter_id:rule{id}:{触发时间点}`、离线 `meter_id:OFFLINE:{判定时间点}`、突变 `meter_id:SPIKE:{stat_date}`、线损 `BALANCE:{stat_date}`。
- **静默窗口（energy 侧行为，平台无需配合）**：同一 `(meter_id, rule_type)` 在静默窗口（默认 300s，sys_config 可调）内重复告警只累加计数不新建；严重级别不静默（可配置）。

### 6.4 TDengine 数据 → energy 告警记录的字段映射

| alarm 表字段 | 瞬时超限 | 离线 | 用量突变 | 损耗超限 |
|---|---|---|---|---|
| rule_type | 1 | 2 | 3 | 4 |
| meter_id / meter_no / meter_name | 该表 | 该表 | 该表 | NULL |
| room_no / tenant_name 快照 | 按表绑定回填 | 按表绑定回填 | 按表绑定回填 | NULL |
| code | 触发规则 ID（字符串化） | `'OFFLINE'` | `'SPIKE'` | `'BALANCE'` |
| content | 内容模板（§6.5） | 内容模板 | 内容模板 | 内容模板 |
| level | 规则配置 | 2（警告） | 规则配置 | 规则配置 |
| alarm_ts | 持续条件成立时点 | 上次上报时间 + 2×cycle | 冻结计算时点 | 校验计算时点 |
| dedup_key | 见 §6.3 | 见 §6.3 | 见 §6.3 | 见 §6.3 |

- 告警编号：`ENG-YYYYMMDD-xxxx`（前缀 sys_config 可配），每日序号重置，应用层生成、唯一索引兜底。
- 状态机（pending→confirmed→resolved→closed）、处理人姓名登记（resolve_name）、alarm_record 留痕与 monitor 同构，见数据库设计。

### 6.5 告警内容模板（保证列表可读性一致）

| 类型 | content 模板 | 示例 |
|---|---|---|
| 瞬时超限 | `{房间号/回路名} {属性名} {val}{单位} 超过 {threshold}{单位} 持续 {sustain_min} 分钟` | `501 功率 3.4kW 超过 3kW 持续 5 分钟` |
| 离线 | `表计 {meter_no}（{meter_name}）超过 {2×cycle} 秒未上报数据` | `表计 MTR501（501电表）超过 600 秒未上报数据` |
| 用量突变 | `{房间号} 当日用量 {val} 较前7日日均 {avg} 偏离 {pct}%` | `501 当日用量 28.5kWh 较前7日日均 9.2kWh 偏离 210%` |
| 损耗超限 | `{日期} 损耗率 {pct}% 超过 {threshold}%（总表 {m} / 子表合计 {s}）` | `2026-12-14 损耗率 6.2% 超过 5%（总表 1200kWh / 子表合计 1125.6kWh）` |

属性名/单位取自 `attribute_map`，与界面口径一致。

## 7. 二期可选契约项（预留，需平台侧开发）

1. **webhook 实时推送**：抄表数据/离线状态实时回调 energy（事件类型、payload、签名、重试策略另立文档）；首期走 TSDB 轮询。
2. **平台侧电表异常事件**：网关支持上报开盖/反接/停走等事件进 `device_event`，energy 增加第五类告警源。
3. **三相分相属性**：物模型补充分相 identifier，支撑 P2 三相不平衡分析。

## 8. 变更管理

1. 本规范带版本号；每次变更升版并在"变更记录"留痕，双方书面确认。
2. 结构性变更（超级表/tag/截断规则/identifier 字典/变比口径）**提前 ≥10 个工作日**通知 energy。
3. 换表/清零/变比调整等连续性破坏事件按 §4.4 即时书面通知（不受 10 个工作日约束）。

## 9. 待确认项汇总（评审时逐条钉死）

| # | 事项 | 责任方 |
|---|---|---|
| 1 | 库名与只读账号开通方式、网络白名单 | 平台 |
| 2 | product_key 取值（建议 `meter`） | 双方 |
| 3 | identifier 字典冻结（首期 4 属性） | 双方 |
| 4 | 电能/功率上报周期数值（建议电能 5min、功率 60s） | 平台 |
| 5 | 变比换算归属（平台落原始表码 vs 网关已换算） | 双方 |
| 6 | 网关抄表失败行为（缺数跳过 or 补传） | 平台 |
| 7 | 三相表是否需要分相 identifier（影响 P2） | 双方 |
| 8 | 网关接入方式（单网关代多表凭证 or 每表虚拟设备） | 平台 |
| 9 | 水表接入时 water 字典冻结（water_total/flow_rate 草案见 §4.3）与水表协议（CJ/T 188 or Modbus） | 双方（接入前） |

## 附录 A：样例数据（完整链路演示）

**示例场景**：501 房间电表与总关口表，两块表在平台看来各是一台设备（energy 1:1 直绑）：

| energy 侧 | meter_no | platform_device_id | product_key | meter_type | multiplier | report_cycle_sec |
|---|---|---|---|---|---|---|
| 501 房间电表（绑 room 501） | MTR501 | MTR501 | meter | 1 租户单相表 | 1 | 300 |
| 总关口表（不绑定） | MTR-MAIN | MTRMAIN | meter | 3 总关口表 | 40 | 300 |

> 总关口表经 CT 接入，变比 40：平台落库原始表码，energy 冻结时乘 40。

### A.1 平台写入：超级表 `telemetry` 中的实际数据

MTR501 每 5min 抄表一次（power 每 60s 一次，样例略举）：

| ts | val | str_value | device_id | product_key | identifier | data_type |
|---|---|---|---|---|---|---|
| 2026-12-14 23:55:00.000 | 8321.50 | NULL | MTR501 | meter | energy_total | numeric |
| 2026-12-15 00:00:00.000 | 8321.86 | NULL | MTR501 | meter | energy_total | numeric |
| 2026-12-15 12:20:00.000 | 8341.60 | NULL | MTR501 | meter | energy_total | numeric |
| 2026-12-15 12:20:00.000 | 3.40 | NULL | MTR501 | meter | power | numeric |
| 2026-12-15 12:20:00.000 | 221.4 | NULL | MTR501 | meter | voltage | numeric |
| 2026-12-15 12:20:00.000 | 8.9 | NULL | MTR501 | meter | current | numeric |
| 2026-12-15 23:55:00.000 | 8358.20 | NULL | MTR501 | meter | energy_total | numeric |

### A.2 energy 查询：日冻结（§5.2 模板，12-16 00:05 任务执行）

```sql
SELECT LAST(val), LAST(ts) FROM {db}.telemetry
WHERE device_id = 'MTR501' AND identifier = 'energy_total'
  AND ts <= '2026-12-15 23:59:59.999';
-- → 8358.20（23:55 抄表值）

SELECT LAST(val), LAST(ts) FROM {db}.telemetry
WHERE device_id = 'MTR501' AND identifier = 'energy_total'
  AND ts <= '2026-12-14 23:59:59.999';
-- → 8321.50
```

冻结计算：`usage_kwh = (8358.20 − 8321.50) × 1 = 36.70 kWh`，写入 meter_daily `(MTR501, 2026-12-15, 8321.50, 8358.20, 36.70, source=1)`。变比演示：关口表表码差 2.50 × 40 = 100.00 kWh。

### A.3 energy 查询：实时快照（§5.1 模板的执行结果）

```sql
SELECT LAST_ROW(ts), device_id, identifier, val
FROM {db}.telemetry WHERE product_key = 'meter'
GROUP BY device_id, identifier;
```

| last_row(ts) | device_id | identifier | val |
|---|---|---|---|
| 2026-12-15 12:20:00.000 | MTR501 | power | 3.40 |
| 2026-12-15 12:20:00.000 | MTR501 | voltage | 221.4 |
| 2026-12-15 12:20:00.000 | MTR501 | current | 8.9 |
| 2026-12-15 12:15:00.000 | MTR501 | energy_total | 8341.50 |
| 2026-12-15 12:10:00.000 | MTRMAIN | energy_total | 45230.80 |

energy 拿结果按 meter 台账消费：power → 501 参数卡与大负荷判定；last_row(ts) 距今 > 600s 的表标离线。

### A.4 energy 告警：大负荷判定（§6.2 规则 1）

501 规则：`power > 3kW 持续 5 分钟`。12:15:00 起 power 连续 6 个轮询周期（30s 间隔）均 > 3.0，12:20:00 判定成立：

1. 去重键 `MTR501内部id:rule{12}:2026-12-15 12:20:00` → INSERT 告警（唯一索引，重复则跳过）
2. 生成告警编号 `ENG-20261215-0001`，rule_type=1，level 按规则
3. content 按 §6.5 模板：`501 功率 3.4kW 超过 3kW 持续 5 分钟`，快照回填 room_no=501、tenant_name=张三
4. 告警列表可见；管理员确认→处理（resolve_name=李电工）→关闭，全程 alarm_record 留痕

### A.5 energy 统计：平衡校验（冻结数据聚合，非时序查询）

12-15 冻结结果：关口表 1200.00 kWh（表码差 30.00×40），50 间租户表合计 985.40，5 块公共表合计 140.20 → `sub_sum = 1125.60`：

```
loss_kwh  = 1200.00 − 1125.60 = 74.40
loss_rate = 74.40 / 1200.00 × 100 = 6.20%  > 5%（阈值）
→ balance_check 置"超限"，触发 ENG-20261215-0002（线损超限）
```

### A.6 汇总：501 房间卡片最终呈现

| 房间 | 租户 | 当前功率 | 今日电量 | 本月电量 | 在线状态 |
|---|---|---|---|---|---|
| 501 | 张三 | 3.4 kW（12:20） | 36.70 kWh | 1012.35 kWh | 🟢 在线 |

数据来源：功率=LAST_ROW(power)；今日电量=meter_daily 冻结值；本月电量=meter_daily 按月合计——展示层混合两条通道，但**计费口径只认冻结表**（§1.2 功能设计）。
