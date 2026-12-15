-- =====================================================================
-- energy 应用业务库建库脚本（MySQL 8.0）
-- 版本   : v0.4
-- 日期   : 2026-12-15
-- 说明   : 公寓楼能耗计量监测平台（apps/energy）自有业务库
--          v0.2 多介质化：从电力计量扩展为能耗计量平台（首期电，预留水/气）
--          1) 新增 attribute_map 表计属性映射（属性集合因介质/型号而异，
--             查询条件/显示名/单位/取值列/业务角色由它驱动）
--          2) meter 新增 medium 介质字段，meter_type 语义改为角色（租户/公共/总表）
--          3) 用量字段通用化 kwh→qty（单位随介质：电 kWh、水 m³）
--          4) price_plan 新增 medium，支持分介质电价/水价
--          v0.3 真实业务缺口补齐（月度运营剧本走查结论）
--          5) bill 新增 bill_type 支持租约结算单（退租/入住按表码区间出账）
--          6) 新增 bill_share_item 公摊明细快照（公摊争议可精确复现）
--          v0.4 缴费口径简化（功能边界定稿 §1.3：缴费属轻量级业务）
--          7) 缴费为全额一次缴清，不支持部分缴费/多笔交易，去除 paid_amount
--          8) 去除催缴登记（bill_reminder 表删除），欠费=已出账未缴费查询视图
--          表计读数经平台写入 TDengine，本库只做直读消费与业务加工
--          （日冻结用量/账单公摊/告警闭环），不存时序明细数据
--          库表规范与 monitor 应用库 v0.7 保持一致-- 命名规范: 1) 表名小写下划线；系统级表统一 sys_ 前缀(sys_user/sys_config/sys_dict_*)
--          2) 外键列命名 <实体>_id；引用 sys_user 的列一律 <语义>_user_id 后缀
--          3) 唯一索引 uk_ 前缀，普通索引 idx_ 前缀
-- 约定   : 1) 主键统一 id BIGINT UNSIGNED AUTO_INCREMENT
--          2) 基础字段统一：created_at / updated_at 自动维护，列序固定在末尾；
--             主数据/配置数据含 deleted_at 软删除；单据/日志/冻结记录 append-only
--             或走状态机不带软删除
--          3) 枚举统一 TINYINT，取值见各字段注释，并在 sys_dict_* 预置字典
--          4) 允许冗余：账单/告警冗余房间号、租户姓名等快照，历史不随台账变更漂移
--          5) 不建物理外键（应用层保证），关联字段必须建索引
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `energy`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;
USE `energy`;

-- =====================================================================
-- 1. 台账主数据：房间 → 租户 → 表计（电/水/气多介质）
-- =====================================================================

CREATE TABLE IF NOT EXISTS `room` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `room_no`    VARCHAR(16)     NOT NULL                COMMENT '房间号(业务主键,如 501=5层01室)',
  `floor_no`   TINYINT         NOT NULL                COMMENT '楼层 1~5',
  `area_m2`    DECIMAL(8,2)    NULL                    COMMENT '建筑面积(公摊按面积分摊的基数)',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1空闲 2已租 3停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_room_no` (`room_no`),
  KEY `idx_floor` (`floor_no`, `status`)
) ENGINE = InnoDB COMMENT = '租户房间台账';

CREATE TABLE IF NOT EXISTS `tenant` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`        VARCHAR(64)     NOT NULL                COMMENT '租户姓名/单位名称',
  `phone`       VARCHAR(20)     NULL                    COMMENT '联系电话',
  `room_id`     BIGINT UNSIGNED NULL                    COMMENT '当前租住房间 room.id(退租后置NULL)',
  `lease_start` DATE            NULL                    COMMENT '租约开始日期',
  `lease_end`   DATE            NULL                    COMMENT '租约结束日期',
  `status`      TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1在租 2已退租',
  `remark`      VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`  DATETIME        NULL                    COMMENT '软删除时间(历史租户保留供账单追溯)',
  PRIMARY KEY (`id`),
  KEY `idx_room` (`room_id`),
  KEY `idx_status` (`status`)
) ENGINE = InnoDB COMMENT = '租户台账(退租留史,历史账单通过 tenant_id 追溯)';

CREATE TABLE IF NOT EXISTS `public_circuit` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`       VARCHAR(64)     NOT NULL                COMMENT '回路名称(走廊照明/电梯/水泵/公共空调等)',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`)
) ENGINE = InnoDB COMMENT = '公共用电回路';

CREATE TABLE IF NOT EXISTS `meter` (
  `id`                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `meter_no`           VARCHAR(32)     NOT NULL                COMMENT '表号(业务主键,出厂编号或管理编号)',
  `name`               VARCHAR(64)     NOT NULL                COMMENT '表计名称(如 501电表/电梯回路表/总关口表)',
  `medium`             TINYINT         NOT NULL DEFAULT 1      COMMENT '介质 1电 2水 3气(预留,决定 identifier 字典与计费单位)',
  `meter_type`         TINYINT         NOT NULL                COMMENT '角色 1租户/末端表 2公共表 3总表/关口表(介质内部差异如单相/三相由 attribute_map 属性集表达)',
  `room_id`            BIGINT UNSIGNED NULL                    COMMENT '绑定房间 room.id(租户表填写)',
  `circuit_id`         BIGINT UNSIGNED NULL                    COMMENT '绑定公共回路 public_circuit.id(公共表填写)',
  `platform_device_id` VARCHAR(32)     NOT NULL                COMMENT '平台设备ID(TDengine tag device_id)',
  `product_key`        VARCHAR(32)     NOT NULL                COMMENT '平台产品标识(按介质一个:电 meter/水 water 预留/气 gas 预留)',
  `report_cycle_sec`   INT             NOT NULL DEFAULT 300    COMMENT '上报周期秒(离线判定=2×此值)',
  `multiplier`         DECIMAL(8,4)    NOT NULL DEFAULT 1      COMMENT '变比(CT/PT或水表脉冲当量,读数×变比=实际用量)',
  `install_location`   VARCHAR(128)    NULL                    COMMENT '安装位置(如 5层配电箱)',
  `status`             TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1在用 2停用(停用不参与冻结/校验/公摊)',
  `last_report_at`     DATETIME        NULL                    COMMENT '最近上报时间(轮询任务刷新,离线判定依据)',
  `remark`             VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`         DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_meter_no` (`meter_no`),
  UNIQUE KEY `uk_platform_device` (`platform_device_id`),
  KEY `idx_room` (`room_id`),
  KEY `idx_circuit` (`circuit_id`),
  KEY `idx_medium_type` (`medium`, `meter_type`, `status`)
) ENGINE = InnoDB COMMENT = '表计台账(电/水/气多介质;一块表唯一绑定一个房间或一个公共回路,总表不绑定;首期仅电介质,水/气为预留扩展)';

CREATE TABLE IF NOT EXISTS `attribute_map` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `meter_id`         BIGINT UNSIGNED NOT NULL                COMMENT '表计 meter.id',
  `identifier`       VARCHAR(64)     NOT NULL                COMMENT '物模型属性标识(=TDengine tag identifier,如 energy_total/flow_total)',
  `biz_role`         VARCHAR(16)     NULL                    COMMENT '业务角色 NULL=纯展示 total=累计表码(冻结/计费绑定) rate=瞬时速率(瞬时超限告警绑定);多介质下同一角色对应不同identifier,由本字段解析',
  `display_name`     VARCHAR(64)     NOT NULL                COMMENT '显示名(如 电表读数/瞬时流量)',
  `unit`             VARCHAR(16)     NULL                    COMMENT '单位(kWh/m³/kW/L·s⁻¹等,展示与口径)',
  `value_type`       TINYINT         NOT NULL DEFAULT 1      COMMENT '取值列 1数值val 2字符串str_value',
  `sort`             INT             NOT NULL DEFAULT 0      COMMENT '排序(参数卡展示顺序)',
  `enabled`          TINYINT         NOT NULL DEFAULT 1      COMMENT '1启用 0停用(网关暂不采集时停用,查询与界面收缩)',
  `source`           VARCHAR(32)     NOT NULL DEFAULT 'manual' COMMENT '配置来源 manual人工 import规范导入',
  `contract_version` VARCHAR(16)     NULL                    COMMENT '生效的对接规范版本(规范变更重导入留痕)',
  `remark`           VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`       DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_meter_identifier` (`meter_id`, `identifier`),
  KEY `idx_biz_role` (`meter_id`, `biz_role`)
) ENGINE = InnoDB COMMENT = '表计属性映射(对接规范 identifier 字典的运行时形式;属性集合因介质/型号而异,动态参数卡/历史曲线属性清单与冻结告警的identifier解析均由此驱动;电表首期预置4属性,水表接入时按 water 字典导入)';

-- =====================================================================
-- 2. 计量与校验：日冻结用量、平衡校验（计费口径的唯一事实来源）
-- =====================================================================

CREATE TABLE IF NOT EXISTS `meter_daily` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `meter_id`      BIGINT UNSIGNED NOT NULL                COMMENT '表计 meter.id',
  `stat_date`     DATE            NOT NULL                COMMENT '统计日期(冻结的是该日 00:00~24:00 用量)',
  `start_reading` DECIMAL(14,2)   NOT NULL                COMMENT '起始表码(前一日末读数,已乘变比;电 kWh 水 m³)',
  `end_reading`   DECIMAL(14,2)   NOT NULL                COMMENT '截止表码(当日末读数,已乘变比)',
  `usage_qty`     DECIMAL(12,2)   NOT NULL                COMMENT '当日用量 = 截止表码 - 起始表码(单位随介质:电 kWh 水 m³)',
  `source`        TINYINT         NOT NULL DEFAULT 1      COMMENT '来源 1自动冻结 2人工修正',
  `remark`        VARCHAR(255)    NULL                    COMMENT '备注(修正原因/缺数标注等)',
  `created_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_meter_date` (`meter_id`, `stat_date`),
  KEY `idx_date` (`stat_date`)
) ENGINE = InnoDB COMMENT = '日冻结用量(每日固定时点取TDengine当日末表码差值落库,冻结identifier经attribute_map biz_role=total解析;账单与校验一律以本表为准,人工修正留痕)';

CREATE TABLE IF NOT EXISTS `balance_check` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `stat_date`    DATE            NOT NULL                COMMENT '校验日期',
  `master_qty`   DECIMAL(12,2)   NOT NULL                COMMENT '总表当日用量(电 kWh 水 m³)',
  `sub_sum_qty`  DECIMAL(12,2)   NOT NULL                COMMENT '全部子表(租户+公共)当日用量合计',
  `loss_qty`     DECIMAL(12,2)   NOT NULL                COMMENT '损耗量 = master_qty - sub_sum_qty(电:线损 水:漏损/产销差,可为负,负值告警复核)',
  `loss_rate`    DECIMAL(5,2)    NOT NULL                COMMENT '损耗率% = loss_qty / master_qty × 100',
  `status`       TINYINT         NOT NULL DEFAULT 1      COMMENT '结果 1正常 2超限',
  `remark`       VARCHAR(255)    NULL                    COMMENT '备注(超限原因分析)',
  `created_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_stat_date` (`stat_date`)
) ENGINE = InnoDB COMMENT = '平衡校验(日频,总表vs子表合计;电:线损 水:产销差;损耗默认并入公共用量参与公摊)';

-- =====================================================================
-- 3. 告警：energy 依据直读数据自行判定，处理闭环存自有库
-- =====================================================================

CREATE TABLE IF NOT EXISTS `alarm_rule` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`        VARCHAR(64)     NOT NULL                COMMENT '规则名称(如 501房间大负荷)',
  `rule_type`   TINYINT         NOT NULL                COMMENT '类型 1瞬时超限(电:大负荷功率 水:瞬时流量) 2离线 3用量突变 4损耗超限',
  `meter_id`    BIGINT UNSIGNED NULL                    COMMENT '作用表计 meter.id NULL=该类型默认规则(离线/损耗天然全局)',
  `threshold`   DOUBLE          NOT NULL                COMMENT '阈值(瞬时超限:电kW 水m³/h 用量突变:%偏离 损耗超限:%)',
  `sustain_min` INT             NOT NULL DEFAULT 0      COMMENT '持续时间分钟(瞬时超限用,0=立即触发)',
  `floor_qty`   DECIMAL(10,2)   NULL                    COMMENT '绝对量下限(用量突变防误报:偏离超阈值且当日用量>此值才告警)',
  `level`       TINYINT         NOT NULL DEFAULT 2      COMMENT '级别 1提示 2警告 3严重',
  `enabled`     TINYINT         NOT NULL DEFAULT 1      COMMENT '1启用 0停用',
  `remark`      VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`  DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  KEY `idx_type_meter` (`rule_type`, `meter_id`)
) ENGINE = InnoDB COMMENT = '异常用量告警规则(瞬时超限判定的identifier经attribute_map biz_role=rate解析;离线判定用 report_cycle_sec×倍数;典型默认:大负荷3kW持续5min/突变50%/损耗5%)';

CREATE TABLE IF NOT EXISTS `alarm` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `alarm_no`        VARCHAR(32)     NOT NULL                COMMENT '告警编号 ENG-YYYYMMDD-xxxx(应用层生成,前缀可配)',
  `rule_type`       TINYINT         NOT NULL                COMMENT '类型 1瞬时超限 2离线 3用量突变 4损耗超限',
  `meter_id`        BIGINT UNSIGNED NULL                    COMMENT '表计 meter.id(损耗类为NULL)',
  `meter_no`        VARCHAR(32)     NULL                    COMMENT '表号(快照冗余)',
  `meter_name`      VARCHAR(64)     NULL                    COMMENT '表计名称(快照冗余)',
  `room_no`         VARCHAR(16)     NULL                    COMMENT '房间号(快照冗余,租户表告警回填)',
  `tenant_name`     VARCHAR(64)     NULL                    COMMENT '当前租户姓名(快照冗余,告警时点)',
  `level`           TINYINT         NOT NULL DEFAULT 2      COMMENT '级别 1提示 2警告 3严重',
  `content`         VARCHAR(512)    NOT NULL                COMMENT '告警内容(如 501 房间功率 3.2kW 超过 3kW 持续 5 分钟)',
  `alarm_ts`        DATETIME        NOT NULL                COMMENT '告警发生/判定时间',
  `dedup_key`       VARCHAR(128)    NOT NULL                COMMENT '去重键 瞬时超限:meter_id:rule{id}:触发时间点 离线:meter_id:OFFLINE:判定时间点 突变:meter_id:SPIKE:{stat_date} 损耗:BALANCE:{stat_date}',
  `status`          TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1待处理 2已确认 3已处理 4已关闭',
  `confirm_user_id` BIGINT UNSIGNED NULL                    COMMENT '确认人 sys_user.id(系统内确认操作者)',
  `confirm_at`      DATETIME        NULL                    COMMENT '确认时间',
  `resolve_name`    VARCHAR(32)     NULL                    COMMENT '处理人姓名(手动填写,现场电工非系统用户)',
  `resolve_at`      DATETIME        NULL                    COMMENT '处理时间',
  `resolve_remark`  VARCHAR(512)    NULL                    COMMENT '处理说明',
  `created_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_alarm_no` (`alarm_no`),
  UNIQUE KEY `uk_dedup` (`dedup_key`),
  KEY `idx_meter_ts` (`meter_id`, `alarm_ts`),
  KEY `idx_status` (`status`),
  KEY `idx_type_level` (`rule_type`, `level`),
  KEY `idx_alarm_ts` (`alarm_ts`)
) ENGINE = InnoDB COMMENT = '异常用量告警(离线告警恢复自动置为已处理;静默窗口内重复告警累加不新建,严重级别不静默)';

CREATE TABLE IF NOT EXISTS `alarm_record` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `alarm_id`         BIGINT UNSIGNED NOT NULL                COMMENT '告警 alarm.id',
  `action`           TINYINT         NOT NULL                COMMENT '动作 1确认 2处理 3关闭 4自动恢复',
  `operator_user_id` BIGINT UNSIGNED NULL                    COMMENT '操作人 sys_user.id NULL=系统(自动恢复)',
  `remark`           VARCHAR(512)    NULL                    COMMENT '备注',
  `created_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_alarm` (`alarm_id`)
) ENGINE = InnoDB COMMENT = '告警处理留痕(append-only)';

-- =====================================================================
-- 4. 账单与公摊（金额一律取冻结用量与价格快照计算，按介质分价）
-- =====================================================================

CREATE TABLE IF NOT EXISTS `price_plan` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `medium`         TINYINT         NOT NULL DEFAULT 1      COMMENT '介质 1电 2水 3气(预留)——分介质维护价格方案',
  `name`           VARCHAR(64)     NOT NULL                COMMENT '方案名称(如 2026年公寓电价)',
  `unit_price`     DECIMAL(10,4)   NOT NULL                COMMENT '单价(电 元/kWh 水 元/m³)',
  `effective_from` DATE            NOT NULL                COMMENT '生效日期',
  `status`         TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1生效 2停用(出账取生效方案,金额存快照)',
  `remark`         VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`     DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  KEY `idx_medium_status_effective` (`medium`, `status`, `effective_from`)
) ENGINE = InnoDB COMMENT = '价格方案(分介质维护;历史方案停用不删档,保证旧账单价可追溯)';

CREATE TABLE IF NOT EXISTS `bill` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `bill_no`         VARCHAR(32)     NOT NULL                COMMENT '账单编号 B-YYYYMM-房间号(月度)/S-YYYYMMDD-房间号(结算,应用层生成)',
  `bill_type`       TINYINT         NOT NULL DEFAULT 1      COMMENT '类型 1月度账单(账期冻结合计) 2租约结算(退租/入住按表码区间)',
  `period`          CHAR(7)         NOT NULL                COMMENT '账期 YYYY-MM(月度=上月用量;结算=出单所在月)',
  `start_date`      DATE            NULL                    COMMENT '用量起期(结算单填;月度账单NULL=账期首日)',
  `end_date`        DATE            NULL                    COMMENT '用量止期(结算单=退租/入住日)',
  `start_reading`   DECIMAL(14,2)   NULL                    COMMENT '起算表码(结算单,已乘变比,取TDengine该日末读数)',
  `end_reading`     DECIMAL(14,2)   NULL                    COMMENT '止算表码(结算单,已乘变比)',
  `tenant_id`       BIGINT UNSIGNED NOT NULL                COMMENT '租户 tenant.id',
  `tenant_name`     VARCHAR(64)     NOT NULL                COMMENT '租户姓名(快照冗余)',
  `room_no`         VARCHAR(16)     NOT NULL                COMMENT '房间号(快照冗余)',
  `meter_id`        BIGINT UNSIGNED NOT NULL                COMMENT '租户表计 meter.id',
  `private_qty`     DECIMAL(12,2)   NOT NULL                COMMENT '私用用量(月度=冻结表按账期合计;结算=止算表码-起算表码;单位随介质)',
  `share_qty`       DECIMAL(12,2)   NOT NULL DEFAULT 0      COMMENT '公摊用量(公共回路+损耗 按规则分摊到本房间,明细见 bill_share_item)',
  `total_qty`       DECIMAL(12,2)   NOT NULL                COMMENT '合计用量 = private_qty + share_qty',
  `price_plan_id`   BIGINT UNSIGNED NULL                    COMMENT '价格方案 price_plan.id',
  `unit_price`      DECIMAL(10,4)   NOT NULL                COMMENT '单价快照(电 元/kWh 水 元/m³)',
  `amount`          DECIMAL(12,2)   NOT NULL                COMMENT '应收金额 = total_qty × unit_price(四舍五入到分)',
  `share_method`    TINYINT         NOT NULL                COMMENT '公摊方式快照 1按用量占比 2按面积 3均摊',
  `status`          TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1草稿 2已出账 3已缴费 4已作废(缴费为全额一次缴清,不支持部分缴费/多笔交易)',
  `creator_user_id` BIGINT UNSIGNED NOT NULL                COMMENT '出账操作人 sys_user.id',
  `confirmed_at`    DATETIME        NULL                    COMMENT '确认出账时间',
  `paid_at`         DATETIME        NULL                    COMMENT '缴费登记时间(全额缴清时登记)',
  `payer_name`      VARCHAR(32)     NULL                    COMMENT '缴费人姓名(手动填写,可为租户本人或代缴人)',
  `remark`          VARCHAR(255)    NULL                    COMMENT '备注(费用争议说明/结算原因等)',
  `created_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bill_no` (`bill_no`),
  UNIQUE KEY `uk_period_tenant_type` (`period`, `tenant_id`, `bill_type`),
  KEY `idx_period` (`period`, `status`),
  KEY `idx_tenant` (`tenant_id`),
  KEY `idx_meter` (`meter_id`)
) ENGINE = InnoDB COMMENT = '租户账单(月度+租约结算两类;私用+公摊+价格快照,单位随介质;作废走状态不物理删除;欠费=status=已出账的筛选视图,不再单独建模)';

CREATE TABLE IF NOT EXISTS `bill_share_item` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `bill_id`      BIGINT UNSIGNED NOT NULL                COMMENT '账单 bill.id',
  `circuit_id`   BIGINT UNSIGNED NULL                    COMMENT '公共回路 public_circuit.id NULL=损耗分摊行',
  `circuit_name` VARCHAR(64)     NULL                    COMMENT '回路名称快照(损耗行标注 损耗分摊)',
  `share_qty`    DECIMAL(12,2)   NOT NULL                COMMENT '本回路分摊到本账单的用量(单位随介质)',
  `share_method` TINYINT         NOT NULL                COMMENT '分摊方式快照 1按用量占比 2按面积 3均摊',
  `remark`       VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_bill` (`bill_id`)
) ENGINE = InnoDB COMMENT = '账单公摊明细快照(出账时由公摊计算写入,append-only;租户质疑公摊构成时可精确复现各回路摊量与基数)';

-- =====================================================================
-- 5. 系统支撑
-- =====================================================================

CREATE TABLE IF NOT EXISTS `sys_user` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `username`      VARCHAR(32)     NOT NULL                COMMENT '登录名',
  `password_hash` VARCHAR(100)    NOT NULL                COMMENT '密码摘要(bcrypt)',
  `display_name`  VARCHAR(64)     NOT NULL                COMMENT '姓名',
  `role`          TINYINT         NOT NULL DEFAULT 1      COMMENT '角色 1管理员(当前唯一角色,预留扩展)',
  `status`        TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0禁用',
  `last_login_at` DATETIME        NULL                    COMMENT '最后登录时间',
  `remark`        VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`    DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE = InnoDB COMMENT = '用户(运营方后台,仅管理员;租户不建账号)';

CREATE TABLE IF NOT EXISTS `sys_dict_type` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`       VARCHAR(64)     NOT NULL                COMMENT '字典名称',
  `type`       VARCHAR(64)     NOT NULL                COMMENT '字典键(业务表枚举字段引用)',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_type` (`type`)
) ENGINE = InnoDB COMMENT = '字典类型';

CREATE TABLE IF NOT EXISTS `sys_dict_data` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `dict_type`  VARCHAR(64)     NOT NULL                COMMENT '所属字典键 sys_dict_type.type',
  `label`      VARCHAR(64)     NOT NULL                COMMENT '显示标签',
  `value`      VARCHAR(64)     NOT NULL                COMMENT '键值(与业务表 TINYINT 枚举值对应)',
  `sort`       INT             NOT NULL DEFAULT 0      COMMENT '排序',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_type_value` (`dict_type`, `value`),
  KEY `idx_type` (`dict_type`)
) ENGINE = InnoDB COMMENT = '字典数据(界面下拉/翻译数据源)';

CREATE TABLE IF NOT EXISTS `sys_config` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `config_key`   VARCHAR(64)     NOT NULL                COMMENT '参数键',
  `config_value` VARCHAR(255)    NOT NULL                COMMENT '参数值',
  `description`  VARCHAR(255)    NULL                    COMMENT '参数说明',
  `updated_by_user_id` BIGINT UNSIGNED NULL                   COMMENT '最后修改人 sys_user.id',
  `created_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_key` (`config_key`)
) ENGINE = InnoDB COMMENT = '系统参数配置(运行可调参数,避免写死代码)';

CREATE TABLE IF NOT EXISTS `tsdb_cursor` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `channel`    VARCHAR(32)     NOT NULL                COMMENT '轮询通道 power功率快照 offline离线判定',
  `cursor_ts`  DATETIME(3)     NOT NULL                COMMENT '已消费水位(最后一条记录时间,毫秒精度)',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_channel` (`channel`)
) ENGINE = InnoDB COMMENT = 'TDengine轮询水位表(崩溃重启后从水位续扫)';

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `operator_user_id` BIGINT UNSIGNED NULL                    COMMENT '操作人 sys_user.id NULL=系统',
  `action`           VARCHAR(64)     NOT NULL                COMMENT '动作(模块.动作 如 meter.create/bill.publish)',
  `target`           VARCHAR(64)     NULL                    COMMENT '操作对象标识',
  `detail`           VARCHAR(512)    NULL                    COMMENT '变更摘要',
  `ip`               VARCHAR(45)     NULL                    COMMENT '来源IP(兼容IPv6)',
  `created_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_operator_time` (`operator_user_id`, `created_at`),
  KEY `idx_action` (`action`)
) ENGINE = InnoDB COMMENT = '审计日志(append-only,台账/冻结修正/出账/缴费全量留痕)';

-- =====================================================================
-- 6. 初始化数据（可选，密码摘要请替换为实际 bcrypt 输出）
-- =====================================================================

-- 默认管理员（密码摘要为占位，上线前必须重置）
INSERT INTO `sys_user` (`username`, `password_hash`, `display_name`, `role`, `remark`)
VALUES ('admin', '$2b$10$REPLACE_ME_WITH_REAL_BCRYPT_HASH', '系统管理员', 1, '初始账号，上线前修改密码')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

-- 运行参数默认值（均可在线调整，与代码内默认值保持一致）
INSERT INTO `sys_config` (`config_key`, `config_value`, `description`) VALUES
  ('contract.version',           'v0.2',  'TDengine对接规范生效版本(attribute_map常量清单启动时与本值比对,不一致则告警提示核对规范)'),
  ('meter.freeze_time',          '00:05', '日冻结执行时点(冻结前一日 00:00~24:00 用量)'),
  ('alarm.offline_multiplier',   '2',     '离线判定阈值 = 表计 report_cycle_sec × 此倍数'),
  ('alarm.silence_window_sec',   '300',   '告警静默窗口秒数,窗口内同表同类重复告警只累加计数'),
  ('alarm.critical_silence',     '0',     '严重级别是否静默 0不静默 1静默'),
  ('alarm.no_prefix',            'ENG',   '告警编号前缀'),
  ('balance.loss_threshold_pct', '5',     '损耗率告警阈值 %(电:线损3~5% 水:产销差10~15%,按介质分别设置)'),
  ('bill.share_method',          '1',     '默认公摊方式 1按用量占比 2按面积 3均摊'),
  ('bill.share_include_loss',    '1',     '损耗是否并入公共用量参与公摊 1是 0否')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

-- 字典预置（枚举值与各表 TINYINT 注释保持一致，可在界面维护）
INSERT INTO `sys_dict_type` (`name`, `type`, `remark`) VALUES
  ('表计介质',   'meter.medium',     'meter.medium'),
  ('表计角色',   'meter.meter_type', 'meter.meter_type'),
  ('告警类型',   'alarm.rule_type',  'alarm.rule_type 与 alarm_rule.rule_type'),
  ('告警级别',   'alarm.level',      'alarm.level'),
  ('账单状态',   'bill.status',      'bill.status'),
  ('公摊方式',   'bill.share_method','bill.share_method')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

INSERT INTO `sys_dict_data` (`dict_type`, `label`, `value`, `sort`) VALUES
  ('meter.medium',      '电',         '1', 1),
  ('meter.medium',      '水',         '2', 2),
  ('meter.medium',      '气',         '3', 3),
  ('meter.meter_type',  '租户/末端表', '1', 1),
  ('meter.meter_type',  '公共表',     '2', 2),
  ('meter.meter_type',  '总表/关口表', '3', 3),
  ('alarm.rule_type',   '瞬时超限',   '1', 1),
  ('alarm.rule_type',   '表计离线',   '2', 2),
  ('alarm.rule_type',   '用量突变',   '3', 3),
  ('alarm.rule_type',   '损耗超限',   '4', 4),
  ('alarm.level',       '提示',       '1', 1),
  ('alarm.level',       '警告',       '2', 2),
  ('alarm.level',       '严重',       '3', 3),
  ('bill.status',       '草稿',       '1', 1),
  ('bill.status',       '已出账',     '2', 2),
  ('bill.status',       '已缴费',     '3', 3),
  ('bill.status',       '已作废',     '4', 4),
  ('bill.share_method', '按用量占比', '1', 1),
  ('bill.share_method', '按面积',     '2', 2),
  ('bill.share_method', '均摊',       '3', 3)
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;
