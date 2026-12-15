# monitor 时序数据库对接规范

> 文档版本：v0.1（2026-12-15）
> 性质：**开发商 A（物联网平台）与开发商 B（monitor）之间的数据契约**，双方按本文档约定执行
> 适用范围：monitor 通过 TDengine 获取设备实时参数、历史数据、设备事件
> 关联文档：`monitor应用功能清单.md`、`monitor应用功能设计.md`、`monitor应用数据库设计(.md/.sql)`

## 变更记录

| 版本 | 日期 | 变更内容 | 确认方 |
|---|---|---|---|
| v0.1 | 2026-12-15 | 初稿：基于平台当前实现整理，待双方评审冻结 | 待确认 |

## 1. 总则

1. TDengine 中与 monitor 相关的时序数据**由平台独家写入**，monitor **只读**，任何情况下不写入、不建表、不修改结构。
2. 平台保证表结构与本文档一致；任何变更必须提前书面通知 monitor 并升版本号（见 §8）。
3. monitor 通过属性映射表（`attribute_map`，含 `contract_version` 字段）落库本文档的约定，规范变更后重新导入即可。

## 2. 库与超级表结构（当前实现，待平台侧确认冻结）

> 库名由平台部署配置决定：**待平台侧提供**（下文以 `{db}` 占位）。

### 2.1 遥测超级表 `telemetry`（样例数据见附录 A）

```sql
CREATE STABLE IF NOT EXISTS {db}.telemetry (
  ts        TIMESTAMP,      -- 时间戳（毫秒精度，见 §3.4）
  val       DOUBLE,         -- 数值型属性值；字符串型属性此列为 NULL
  str_value NCHAR(256)      -- 字符串型属性值；数值型属性此列为 NULL
) TAGS (
  device_id   NCHAR(32),    -- 平台设备ID = monitor 采集点 platform_device_id
  product_key NCHAR(32),    -- 产品标识（如 cnc），双方约定，见 §4.2
  identifier  NCHAR(64),    -- 物模型属性标识，双方约定，见 §4.3
  data_type   NCHAR(16)     -- 属性数据类型标记（numeric/string）
);
```

### 2.2 事件超级表 `device_event`

```sql
CREATE STABLE IF NOT EXISTS {db}.device_event (
  ts      TIMESTAMP,        -- 事件时间戳（毫秒）
  payload NCHAR(2048)       -- 事件负载 JSON 字符串（超长截断，见 §3.5）
) TAGS (
  device_id   NCHAR(32),
  product_key NCHAR(32),
  event_id    NCHAR(64),    -- 事件标识（如 machineAlarm / programFinished）
  level       NCHAR(16)     -- 事件级别（info/warning/critical 等，见 §4.4）
);
```

### 2.3 子表命名规则（monitor 通常不需要直接依赖）

| 类型 | 规则 | 示例 |
|---|---|---|
| 遥测子表 | `t_{device_id截断24}_{identifier截40}`（小写，非法字符替换） | `t_dev001_spindlespeed` |
| 事件子表 | `e_{device_id截断24}_{event_id截40}`（小写，非法字符替换，与遥测规则一致） | `e_dev001_machinealarm` |

monitor 查询一律走**超级表 + tag 过滤**，不直接依赖子表名，避免平台命名调整影响。

## 3. 数据写入规则（平台职责）

### 3.1 列选择规则

| 属性类型 | val 列 | str_value 列 | 说明 |
|---|---|---|---|
| 数值（double/int 等） | 写入 | NULL | `data_type` 标记为数值类 |
| 字符串（text/enum/date） | NULL | 写入 | enum 按原值字符串写入 |
| struct / array | NULL | JSON 序列化后写入 | **截断至 256 字符**，业务侧控制负载大小 |

### 3.2 幂等与重复写入承诺（重要）

monitor 以 `(device_id, event_id, ts)` 作为告警去重键（唯一索引兜底）。平台承诺：**同一条设备事件重复消费/重试时，ts 与 payload 内容保持稳定，不重复写入**；若写入失败重试导致重复行，monitor 以唯一索引跳过，平台无需特殊处理。

### 3.3 乱序与设备时钟偏差

平台对上报时间戳做合法性校验：与服务器时间偏差超过 **7 天** 的报文按服务器当前时间落库（当前实现行为，双方知悉即可）。monitor 不应假设 `ts` 一定等于设备端时间。

### 3.4 时间戳格式

- 库内为 TIMESTAMP（毫秒精度）；SQL 交互使用 `yyyy-MM-dd HH:mm:ss.SSS` 字符串形式。
- monitor 侧入库（MySQL）前统一转换为本地时区 DATETIME。

### 3.5 截断限制

| 字段 | 上限 | 超限行为 |
|---|---|---|
| `str_value` | 256 字符 | 平台截断 |
| `device_event.payload` | 2048 字符 | 平台 JSON 截断（可能破坏 JSON 完整性，业务负载应控制在此内） |
| tag：device_id ≤32、product_key ≤32、identifier ≤64 | — | 双方约定 ID 时即遵守 |

## 4. ID 与字典约定（双方共同）

### 4.0 术语对照（重要：两系统对同一实体的不同叫法）

| 平台侧术语 | monitor 侧术语 | 关系 | 说明 |
|---|---|---|---|
| 设备（device） | 采集点（collect_point） | 1:1 | 平台最小接入实体是"设备"（有凭证/在线状态/物模型）；机床上的主控、电表、传感器盒在平台看来各是一台"设备"，monitor 包装为"采集点" |
| 设备ID（tag `device_id`） | `collect_point.platform_device_id` | 值相同 | monitor 字段名带 `platform_` 前缀以区别于自身内部主键 `point_id`；该值原样用作 TDengine 查询条件 |
| 产品（product） | product_key | 1:1 | 如 `cnc`，见 §4.2 |
| 物模型属性（identifier） | 属性映射（attribute_map.identifier） | 值相同 | 字典见 §4.3 |
| 机床（机器） | machine | 1:N | 平台**没有**"机床"概念，一台机床 = 多台平台设备的业务聚合，聚合关系仅存在于 monitor |

> 结论：`platform_device_id` 命名保留"device"是有意的——它指向平台的实体类型；monitor 内部主键为 `point_id`，两者语义不同，不得混用。

### 4.1 两层 ID 模型

```
monitor 机床 machine_id（业务主键）
   └── 采集点 platform_device_id + product_key   ← 对应 TDengine tag device_id
         └── 属性 identifier                      ← 对应 TDengine tag identifier
```

### 4.2 product_key 约定

- 数控机床统一产品标识建议 `cnc`（**待确认**）；每类产品一个 product_key，monitor 台账按采集点维护。

### 4.3 identifier 字典（首期清单）

| 分类 | identifier | 类型 | 单位 | 说明 |
|---|---|---|---|---|
| 状态 | workState | string | — | enum 语义：RUNNING/IDLE/ALARM/OFF，**取值集合待双方逐字确认** |
| 状态 | programNo | string | — | 当前加工程序号 |
| 状态 | partCount | numeric | 件 | 累计加工件数 |
| 主轴 | spindleSpeed | numeric | rpm | 主轴转速 |
| 主轴 | spindleLoad | numeric | % | 主轴负载 |
| 进给 | feedRate | numeric | mm/min | 进给速度 |
| 进给 | feedOverride | numeric | % | 进给倍率 |
| 轴 | axesPos | string | — | JSON（X/Y/Z 坐标），≤256 字符 |
| 报警 | alarmCode | numeric | — | 当前报警号 |
| 报警 | alarmText | string | — | 报警描述，≤256 字符 |
| 能耗 | powerKw | numeric | kW | 有电表采集点才有 |

- 事件：`machineAlarm`（机床报警，payload 结构见 §6.2）、`machineAlarmRecover`（报警恢复，见 §6.3）、`programFinished`（程序完成）。
- 字典扩展流程：新属性 → 平台书面提供 identifier/类型/单位 → monitor 更新 attribute_map → 生效。

### 4.3.1 关键参数优先级与业务用途（双方对齐"采集什么最有价值"）

> 本节说明各参数对 monitor 业务的意义与优先级，作为网关侧采集优先级配置和物模型排期的参考。网关暂时采不到低优先级参数时，monitor 在 attribute_map 中停用对应属性即可，不影响系统运行。

**第一梯队：状态与产量（必须项，缺失则看板与 OEE 无法成立）**

| identifier | 业务用途 |
|---|---|
| `workState` | **一切展示的基石**：机床状态墙、离线判定、OEE 时间稼动率（运行时长÷计划运行时长）、待机损失分析 |
| `partCount` | 产量统计、班次产量报表、大屏"当日产量"指标卡 |
| `programNo` | 工艺追溯（该件由哪个程序加工）、按产品维度统计稼动率、识别空跑（程序号未变但状态为 RUNNING） |

**第二梯队：负载与工艺（设备健康分析核心，`spindleLoad` 价值密度最高）**

| identifier | 业务用途 |
|---|---|
| `spindleLoad` | **唯一能在设备损坏前给出信号的参数**：刀具磨损、装夹异常、材料硬点先体现在负载上，是阈值告警规则（§6.1 阈值类）的主要监控对象 |
| `spindleSpeed` | 工艺参数追溯；与负载组合判读（高速低载=空切，低速高载=重切削/堵转风险） |
| `feedOverride` | 反映操作工干预程度，长期低倍率提示程序参数不合理或刀具状态差，是工艺改进线索 |
| `feedRate` / `axesPos` | 辅助切削状态判断与调试追溯，首期可低优先级 |

**第三梯队：报警（维护闭环起点）**

`machineAlarm` 事件（payload 含报警代码+中文描述+等级，见 §6.2）：告警中心的数据源，驱动确认→处理→销项闭环；报警代码统计可定位"惯犯机床"与"惯犯故障"。

**第四梯队：能耗（有电表采集点才有，增强项）**

`powerKw`：能耗统计、单件能耗成本；与 `workState` 组合可识别待机空耗（非生产时段持续用电）。

**优先级结论**：`workState` + `partCount` 为及格线；`spindleLoad` 为告警价值核心；报警事件决定维护响应速度；其余为分析增强项。网关接入排期建议按此顺序。

### 4.4 事件 level 取值

`info` / `warning` / `critical`（与 monitor 告警级别 1/2/3 对应）。**集合待平台侧确认**。

## 5. monitor 查询规范（只读）

### 5.1 实时快照（看板轮询，建议间隔 10s）

```sql
SELECT LAST_ROW(ts), device_id, identifier, val, str_value
FROM {db}.telemetry
WHERE product_key = 'cnc'
GROUP BY device_id, identifier;
```

### 5.2 历史曲线（时间窗聚合，仅数值属性）

```sql
SELECT _wstart AS ts, AVG(val) AS val
FROM {db}.telemetry
WHERE device_id = '{device_id}' AND identifier = '{identifier}'
  AND ts >= '{start}' AND ts <= '{end}'
INTERVAL(1m);          -- 粒度 1m/5m/1h/1d，聚合 AVG/MAX/MIN/SUM
```

### 5.3 事件轮询（告警发现，建议间隔 ≤30s，水位推进）

```sql
SELECT ts, device_id, product_key, event_id, level, payload
FROM {db}.device_event
WHERE ts >= '{水位时间}' AND ts < '{当前时间}'
  AND device_id IN (启用采集点的 device_id 清单)
ORDER BY ts DESC
LIMIT 500;
```

- monitor 自有库维护轮询**水位**（上次已读到的时间戳），按水位增量拉取，配合 `dedup_key` 唯一索引兜底。
- 水位表 `tsdb_cursor`（channel + cursor_ts）已包含在 monitor 建库脚本 `monitor应用数据库设计.sql` v0.4 中，服务重启后从水位续扫。

### 5.4 只读约束

- 平台为 monitor 开**只读账号**，仅授予 `{db}` 的 SELECT 权限；账号与网络白名单由平台提供（**待平台侧提供开通方式**）。
- monitor 不得执行任何 DDL/DML；连接串仅存服务端配置。

## 6. 告警数据规范

### 6.1 告警类型与数据分布

| 类型 | 发现方 | 数据位置 |
|---|---|---|
| 设备报警（机床自报） | monitor 轮询 `device_event` | TDengine（本规范 §2.2） |
| 阈值告警 | monitor 依自有 `alarm_rule` 读取 LAST_ROW 判定 | monitor 自有库 |
| 离线告警 | monitor 按 `2×report_cycle_sec` 判定 | monitor 自有库 |
| 平台规则引擎告警 | 平台（当前写平台自有 MySQL） | **不进 TDengine**；如需进，属二期契约项（见 §7） |

### 6.2 告警类事件的 payload 结构（`event_id = machineAlarm`）

平台要求设备/网关侧将机床自报报警以统一事件写入 `device_event`，payload 为 JSON：

```json
{
  "code": 1012,
  "text": "伺服过载",
  "axis": "X"
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| code | number | 是 | 报警代码（对应机床品牌报警表；字符串型代码以字符串写入，双方约定一致性） |
| text | string ≤200 | 是 | 报警描述 |
| axis / module | string ≤16 | 否 | 关联轴、模块或子编号（如 X/Y/Z、主轴/刀库） |

- payload 整体 ≤2048（平台截断上限），业务侧控制在 ~1KB 内，避免截断破坏 JSON。
- 告警类事件 **统一 event_id = `machineAlarm`**（不同机床品牌共用同一事件名，差异放 payload.code）。
- level 取值与 monitor 映射：`info→1 提示`、`warning→2 警告`、`critical→3 严重`；机床自报报警默认 `critical`，无法判定时由 monitor 按 code 白名单降级为 2。

### 6.3 恢复事件规范（`event_id = machineAlarmRecover`）

报警解除时，设备/网关侧应上报恢复事件：

```json
{
  "code": 1012,
  "text": "伺服过载恢复",
  "axis": "X"
}
```

- 恢复事件 `level = info`，payload 的 **code 必须与原报警一致**（monitor 靠 code 匹配）。
- monitor 处理：按 `(device_id, code)` 匹配该设备**最新一条未关闭**的该代码告警 → 自动置为"已处理"（status=3，留痕 action=5 自动恢复）；不重复生成新告警（恢复事件本身不建告警记录）。
- **降级行为**：若设备/网关不支持恢复事件上报，报警保持待人工关闭，monitor 不猜测恢复。规范要求网关侧尽量上报，具体支持程度**列入待确认**。
- 离线告警无需恢复事件：重新收到该采集点 LAST_ROW 数据即自动恢复（monitor 自行判定）。

### 6.4 去重与静默

- **去重键**：`{device_id}:{event_id}:{ts毫秒字符串}`，如 `MC001CNC:machineAlarm:2026-12-15 11:18:23.512`。事件表唯一索引兜底，平台幂等承诺见 §3.2。
- **静默窗口（monitor 侧行为，平台无需配合）**：同一 `(device_id, code)` 在 **5 分钟静默窗口**内再次报警，不新建告警记录，仅在原告警上累加计数/刷新最后时间，避免机床抖动刷屏。
- 静默窗口时长可配置；critical 级别不静默（每次都可见，仍合并到同一记录）。

### 6.5 TDengine 行 → monitor 告警记录的字段映射

| alarm 表字段 | 设备报警来源 | 阈值告警 | 离线告警 |
|---|---|---|---|
| source | 1（device_event） | 2（规则判定） | 3（超时判定） |
| event_id | 事件的 event_id（machineAlarm/machineAlarmRecover） | NULL | NULL |
| code | payload.code（原样） | 触发规则 ID（字符串化） | `'OFFLINE'` |
| content | payload.text（≤512） | 内容模板（见 §6.6） | 内容模板 |
| level | level 映射（§6.2） | 规则配置的 level | 2（警告） |
| alarm_ts | 事件 ts | 触发判定成立的时间点 | 上次上报时间 + 2×cycle |
| dedup_key | device_id:event_id:ts | device_id:rule{id}:{触发时间点} | device_id:OFFLINE:{上次上报时间点} |

- 告警编号规则：`MON-YYYYMMDD-xxxx`，每日序号重置，应用层生成、唯一索引兜底。
- 告警处理闭环字段（confirm/resolve/work_order_id）与本规范无关，见数据库设计文档。

### 6.6 告警内容模板（保证列表可读性一致）

| 类型 | content 模板 | 示例 |
|---|---|---|
| 设备报警 | 直接取 payload.text，前缀机床编号由列表列呈现 | `伺服过载（X轴）` |
| 阈值告警 | `{显示名} {val}{单位} {op}{阈值}，持续{秒}秒` | `主轴负载 76.5% > 90%，持续30秒` |
| 离线告警 | `采集点 {platform_device_id} 超过 {2×cycle} 秒未上报数据` | `采集点 MC001CNC 超过 120 秒未上报数据` |

显示名/单位取自 `attribute_map`，与界面口径一致。

## 7. 二期可选契约项（预留，需平台侧开发）

1. **平台告警写入 TDengine**：新增告警超级表（结构待定），monitor 免自算阈值告警。
2. **webhook 实时推送**：告警/事件实时回调 monitor（事件类型、payload、签名、重试策略另立文档）。

## 8. 变更管理

1. 本规范带版本号；每次变更升版并在"变更记录"留痕，双方书面确认。
2. 结构性变更（超级表/tag/截断规则/字典）**提前 ≥10 个工作日**通知 monitor。
3. monitor `attribute_map.contract_version` 记录生效版本；查询行为始终以映射表为准，规范升级不改代码。

## 9. 待确认项汇总（评审时逐条钉死）

| # | 事项 | 责任方 |
|---|---|---|
| 1 | 库名与只读账号开通方式、网络白名单 | 平台 |
| 2 | product_key 取值（建议 `cnc`） | 双方 |
| 3 | workState 枚举取值集合 | 双方 |
| 4 | 事件 level 取值集合 | 平台 |
| 5 | 各属性上报周期（默认建议 10s，状态类 5s） | 平台 |
| 6 | identifier 字典冻结（首期 11 属性 + 3 事件） | 双方 |
| 7 | 网关是否支持上报报警恢复事件（machineAlarmRecover），不支持时告警走人工关闭 | 平台 |

## 附录 A：样例数据（完整链路演示）

**示例场景**：一车间产线上的机床 **MC-001**（FANUC 加工中心），两个采集点：

| monitor 侧 | platform_device_id | product_key | point_type | report_cycle_sec |
|---|---|---|---|---|
| 主控系统采集点 | `MC001CNC` | cnc | 1 主控 | 10 |
| 电表采集点 | `MC001PM` | cnc | 2 电表 | 30 |

### A.1 平台写入：超级表 `telemetry` 中的实际数据

超级表视角（`SELECT * FROM {db}.telemetry ...`），一行一个属性一条报文：

| ts | val | str_value | device_id | product_key | identifier | data_type |
|---|---|---|---|---|---|---|
| 2026-12-15 11:20:00.000 | 8200.0 | NULL | MC001CNC | cnc | spindleSpeed | numeric |
| 2026-12-15 11:20:00.000 | 76.5 | NULL | MC001CNC | cnc | spindleLoad | numeric |
| 2026-12-15 11:20:00.000 | 3500.0 | NULL | MC001CNC | cnc | feedRate | numeric |
| 2026-12-15 11:20:00.000 | 100.0 | NULL | MC001CNC | cnc | feedOverride | numeric |
| 2026-12-15 11:20:00.000 | 128.0 | NULL | MC001CNC | cnc | partCount | numeric |
| 2026-12-15 11:20:00.000 | NULL | RUNNING | MC001CNC | cnc | workState | string |
| 2026-12-15 11:20:00.000 | NULL | O1234 | MC001CNC | cnc | programNo | string |
| 2026-12-15 11:20:00.000 | NULL | {"x":125.4,"y":-30.2,"z":88.0} | MC001CNC | cnc | axesPos | string |
| 2026-12-15 11:20:15.000 | 23.6 | NULL | MC001PM | cnc | powerKw | numeric |

物理存储是按 (device_id, identifier) 拆分的子表，平台写入语句形如：

```sql
INSERT INTO {db}.t_mc001cnc_spindlespeed
  USING {db}.telemetry TAGS ('MC001CNC', 'cnc', 'spindleSpeed', 'numeric')
VALUES ('2026-12-15 11:20:00.000', 8200.0, NULL);

INSERT INTO {db}.t_mc001cnc_workstate
  USING {db}.telemetry TAGS ('MC001CNC', 'cnc', 'workState', 'string')
VALUES ('2026-12-15 11:20:00.000', NULL, 'RUNNING');
```

### A.2 平台写入：超级表 `device_event` 中的报警事件

机床发生伺服过载报警时，平台写入：

| ts | payload | device_id | product_key | event_id | level |
|---|---|---|---|---|---|
| 2026-12-15 11:18:23.512 | {"code":1012,"text":"伺服过载","axis":"X"} | MC001CNC | cnc | machineAlarm | critical |
| 2026-12-15 11:19:40.105 | {"code":1012,"text":"伺服过载","axis":"X"} | MC001CNC | cnc | machineAlarm | critical |
| 2026-12-15 11:32:05.880 | {"code":1012,"text":"伺服过载恢复","axis":"X"} | MC001CNC | cnc | machineAlarmRecover | info |

> 第二行演示重复消费场景：平台重试导致同一事件再次出现，ts 与内容保持一致——monitor 用去重键 `MC001CNC:machineAlarm:2026-12-15 11:18:23.512` 命中唯一索引直接跳过，不会生成两条告警（§3.2 承诺）。
> 第三行为恢复事件（§6.3）：monitor 按 `(device_id, code)` 匹配到未关闭告警 MON-20261215-0001，自动置为"已处理"并留痕，恢复事件本身不生成新告警。

### A.3 monitor 查询：实时快照（§5.1 模板的执行结果）

```sql
SELECT LAST_ROW(ts), device_id, identifier, val, str_value
FROM {db}.telemetry WHERE product_key = 'cnc'
GROUP BY device_id, identifier;
```

返回（每设备每属性一行，其他机床数据同理混在全量结果中）：

| last_row(ts) | device_id | identifier | val | str_value |
|---|---|---|---|---|
| 11:20:00.000 | MC001CNC | workState | NULL | RUNNING |
| 11:20:00.000 | MC001CNC | spindleSpeed | 8200.0 | NULL |
| 11:20:00.000 | MC001CNC | spindleLoad | 76.5 | NULL |
| 11:20:15.000 | MC001PM | powerKw | 23.6 | NULL |

monitor 拿结果按 `attribute_map` 回填（spindleSpeed → "主轴转速"，unit rpm，data_type=1 数值），聚合进机床卡片。

### A.4 monitor 查询：历史曲线（§5.2 模板的执行结果）

```sql
SELECT _wstart AS ts, AVG(val) AS val
FROM {db}.telemetry
WHERE device_id = 'MC001CNC' AND identifier = 'spindleLoad'
  AND ts >= '2026-12-15 10:00:00.000' AND ts <= '2026-12-15 11:20:00.000'
INTERVAL(1m);
```

| ts | val |
|---|---|
| 10:58:00.000 | 42.3 |
| 10:59:00.000 | 45.1 |
| 11:00:00.000 | 71.8 |
| 11:01:00.000 | 74.2 |

（11:00 起负载抬升，可解释为开始加工或用于核对阈值告警触发过程）

### A.5 monitor 轮询：事件水位拉取（§5.3 模板的执行结果）

假设上次水位为 `2026-12-15 11:18:00.000`：

```sql
SELECT ts, device_id, event_id, level, payload
FROM {db}.device_event
WHERE ts >= '2026-12-15 11:18:00.000' AND ts < '2026-12-15 11:18:30.000'
  AND device_id IN ('MC001CNC', 'MC001PM')
ORDER BY ts DESC LIMIT 500;
```

返回 1 行（即 A.2 第一行）。monitor 的处理动作链：

1. 去重键 `MC001CNC:machineAlarm:2026-12-15 11:18:23.512` → INSERT 告警（唯一索引，重复则跳过）
2. 生成告警编号 `MON-20261215-0001`，source=1 设备报警，level=3 严重（critical↔3 映射）
3. 写入 alarm 表 + alarm_record；机床 MC-001 快照状态置为 **3 报警**
4. 推进水位至 `11:18:23.512`

### A.6 汇总：机床卡片最终呈现

| 机床 | 状态 | 主轴转速 | 主轴负载 | 进给倍率 | 功率 | 程序号 |
|---|---|---|---|---|---|---|
| MC-001 | 🔴 报警（MON-20261215-0001 伺服过载） | 8200 rpm | 76.5 % | 100 % | 23.6 kW（电表点） | O1234 |

判定依据：存在未关闭的 critical 告警 → 状态"报警"（判定优先级见功能设计 M3）；功率来自电表采集点、工艺参数来自主控采集点——两台平台"设备"在 monitor 侧聚合为一台机床（§4.0 术语对照）。
