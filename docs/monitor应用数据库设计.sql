-- =====================================================================
-- monitor 应用业务库建库脚本（MySQL 8.0）
-- 版本   : v0.7
-- 日期   : 2026-12-15
-- 说明   : 车间数控机床监控与维护上层应用（apps/monitor）自有业务库
--          TDengine 直读对接见《TDengine 数据对接规范》，本库不存时序数据
-- 命名规范: 1) 表名小写下划线；系统级表统一 sys_ 前缀(sys_user/sys_config)
--          2) 外键列命名 <实体>_id；引用 sys_user 的列一律 <语义>_user_id 后缀
--          3) 唯一索引 uk_ 前缀，普通索引 idx_ 前缀
-- 约定   : 1) 主键统一 id BIGINT UNSIGNED AUTO_INCREMENT
--          2) 基础字段统一：created_at / updated_at 自动维护，列序固定在末尾；
--             主数据/配置数据含 deleted_at 软删除；单据/日志/流水 append-only 不带软删除
--          3) 枚举统一 TINYINT，取值见各字段注释
--          4) 允许冗余：单据表冗余机床编码/名称等快照，历史不随台账变更漂移
--          5) 不建物理外键（应用层保证），关联字段必须建索引
-- v0.2   : 参照主流 CMMS/EAM 补齐——tsdb_cursor / sys_config / 保养计划项与任务项 /
--          备件台账与工单备件消耗 / 工单工时字段 / sys_attachment；alarm 静默计数字段
-- v0.3   : 一致性修正——用户外键统一 *_user_id 后缀；attribute_map/alarm_rule/
--          maintenance_plan_item 补软删除；新增 shift 班次定义（班次报表基础数据）、
--          spare_part_record 备件出入库流水（库存变动可追溯）；alarm_rule 增加回差字段
-- v0.4   : 按需求裁剪——不做备件库存管理，删除 spare_part/spare_part_record/
--          work_order_part 三表；更换备件/费用在工单 remark 登记
-- v0.5   : 角色收敛——系统仅设管理员一个角色，现场人员（维修工/操作工）不建账号：
--          删除 sys_user.workshop_id 数据范围；机床责任人/工单负责人/保养执行人
--          改为姓名文本登记；工单状态机简化为单人流转（待处理→处理中→待验收→已关闭）；
--          machine 增加资产状态字段与 machine_status_log 生命周期登记表（仅登记不流转）
-- v0.6   : 现场经手人补齐文本登记——machine_status_log.operator_user_id 改 operator_name、
--          alarm.resolve_user_id 改 resolve_name（均为手动填写姓名，非系统用户）；
--          系统内操作者（确认人/创建人/日志操作人等）保留 *_user_id 引用 sys_user
-- v0.7   : 功能裁剪与新增——删除维修工单/维护保养全部 6 表（work_order/work_order_log/
--          maintenance_plan/maintenance_plan_item/maintenance_task/maintenance_task_item），
--          alarm 去掉 work_order_id 关联，sys_config 去掉 workorder.* 参数，
--          sys_attachment 一并移除；新增 machine_document 设备文档表
--          （说明书/图纸/证书分类管理，元数据入库文件存磁盘）；
--          新增 sys_dict_type/sys_dict_data 字典表（含文档类型/资产状态/告警级别预置）
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `monitor`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `monitor`;

-- =====================================================================
-- 1. 组织与用户
-- =====================================================================

CREATE TABLE IF NOT EXISTS `workshop` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`       VARCHAR(32)     NOT NULL                COMMENT '车间编码',
  `name`       VARCHAR(64)     NOT NULL                COMMENT '车间名称',
  `sort`       INT             NOT NULL DEFAULT 0      COMMENT '排序',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`)
) ENGINE = InnoDB COMMENT = '车间';

CREATE TABLE IF NOT EXISTS `production_line` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `workshop_id` BIGINT UNSIGNED NOT NULL                COMMENT '所属车间 workshop.id',
  `code`        VARCHAR(32)     NOT NULL                COMMENT '产线编码',
  `name`        VARCHAR(64)     NOT NULL                COMMENT '产线名称',
  `sort`        INT             NOT NULL DEFAULT 0      COMMENT '排序',
  `status`      TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`      VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`  DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_workshop` (`workshop_id`)
) ENGINE = InnoDB COMMENT = '产线';

CREATE TABLE IF NOT EXISTS `shift` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`       VARCHAR(32)     NOT NULL                COMMENT '班次编码(如 D/N)',
  `name`       VARCHAR(64)     NOT NULL                COMMENT '班次名称(白班/夜班)',
  `start_time` TIME            NOT NULL                COMMENT '开始时刻',
  `end_time`   TIME            NOT NULL                COMMENT '结束时刻(跨零点见cross_day)',
  `cross_day`  TINYINT         NOT NULL DEFAULT 0      COMMENT '是否跨零点 0否 1是(夜班22:00-06:00)',
  `sort`       INT             NOT NULL DEFAULT 0      COMMENT '排序',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`)
) ENGINE = InnoDB COMMENT = '班次定义(车间级全局班次,OEE/报表按班次切分时间窗的基础数据)';

CREATE TABLE IF NOT EXISTS `sys_user` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `username`      VARCHAR(64)     NOT NULL                COMMENT '登录名',
  `password_hash` VARCHAR(128)    NOT NULL                COMMENT '密码摘要(bcrypt)',
  `display_name`  VARCHAR(64)     NOT NULL                COMMENT '姓名',
  `phone`         VARCHAR(20)     NULL                    COMMENT '手机号',
  `role`          TINYINT         NOT NULL DEFAULT 1      COMMENT '角色 1管理员(当前唯一角色,预留扩展)',
  `status`        TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0禁用',
  `last_login_at` DATETIME        NULL                    COMMENT '最后登录时间',
  `remark`        VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`    DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE = InnoDB COMMENT = '用户(仅管理员,现场人员不建账号)';

-- =====================================================================
-- 2. 设备台账：机床 → 采集点 → 属性映射（+ 设备文档归档）
--    TDengine 的 device_id 挂在采集点上；一台机床 1:N 采集点
-- =====================================================================

CREATE TABLE IF NOT EXISTS `machine` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`            VARCHAR(32)     NOT NULL                COMMENT '机床编号(业务主键 如MC-001)',
  `name`            VARCHAR(64)     NOT NULL                COMMENT '机床名称',
  `brand`           VARCHAR(64)     NULL                    COMMENT '品牌(FANUC/西门子/广数等)',
  `model`           VARCHAR(64)     NULL                    COMMENT '型号',
  `workshop_id`     BIGINT UNSIGNED NOT NULL                COMMENT '所属车间(冗余 便于筛选)',
  `line_id`         BIGINT UNSIGNED NOT NULL                COMMENT '所属产线 production_line.id',
  `location`        VARCHAR(128)    NULL                    COMMENT '安装位置',
  `owner_name`      VARCHAR(32)     NULL                    COMMENT '责任人姓名(文本登记,现场人员非系统用户)',
  `commissioned_at` DATE            NULL                    COMMENT '投运日期',
  `asset_status`    TINYINT         NOT NULL DEFAULT 1      COMMENT '资产状态 1在用 2停用 3维修中 4报废(人工维护,变更写machine_status_log)',
  `status`          TINYINT         NOT NULL DEFAULT 0      COMMENT '快照状态 0未知 1运行 2待机 3报警 4离线(轮询任务刷新)',
  `last_report_at`  DATETIME        NULL                    COMMENT '最后上报时间(快照)',
  `remark`          VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`      DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_workshop` (`workshop_id`),
  KEY `idx_line` (`line_id`),
  KEY `idx_status` (`status`)
) ENGINE = InnoDB COMMENT = '机床台账';

CREATE TABLE IF NOT EXISTS `machine_status_log` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `machine_id`       BIGINT UNSIGNED NOT NULL                COMMENT '机床 machine.id',
  `from_status`      TINYINT         NOT NULL                COMMENT '变更前资产状态 1在用 2停用 3维修中 4报废',
  `to_status`        TINYINT         NOT NULL                COMMENT '变更后资产状态',
  `operator_name`    VARCHAR(32)     NULL                    COMMENT '操作人姓名(手动填写,现场经手人非系统用户)',
  `remark`           VARCHAR(255)    NULL                    COMMENT '变更原因/备注',
  `created_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_machine_time` (`machine_id`, `created_at`)
) ENGINE = InnoDB COMMENT = '设备生命周期登记表(append-only,资产状态变更留痕,仅登记不做审批流转;运行状态快照不在此表)';

CREATE TABLE IF NOT EXISTS `collect_point` (
  `id`                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `machine_id`         BIGINT UNSIGNED NOT NULL                COMMENT '所属机床 machine.id',
  `point_type`         TINYINT         NOT NULL DEFAULT 1      COMMENT '类型 1主控系统 2电表 3传感器 4其他',
  `platform_device_id` VARCHAR(32)     NOT NULL                COMMENT '平台设备ID(TDengine tag device_id)',
  `product_key`        VARCHAR(32)     NOT NULL                COMMENT '平台产品标识(TDengine tag product_key)',
  `report_cycle_sec`   INT             NOT NULL DEFAULT 60     COMMENT '上报周期秒(离线阈值=2×此值)',
  `status`             TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用(停用不参与判定)',
  `remark`             VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`         DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_platform_device` (`platform_device_id`),
  KEY `idx_machine` (`machine_id`)
) ENGINE = InnoDB COMMENT = '采集点';

CREATE TABLE IF NOT EXISTS `attribute_map` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `point_id`         BIGINT UNSIGNED NOT NULL                COMMENT '所属采集点 collect_point.id',
  `identifier`       VARCHAR(64)     NOT NULL                COMMENT '物模型属性标识(TDengine tag identifier)',
  `display_name`     VARCHAR(64)     NOT NULL                COMMENT '界面显示名',
  `unit`             VARCHAR(16)     NULL                    COMMENT '单位(rpm/%/mm/min)',
  `data_type`        TINYINT         NOT NULL DEFAULT 1      COMMENT '数据类型 1数值(val) 2字符串(str_value)',
  `enabled`          TINYINT         NOT NULL DEFAULT 1      COMMENT '1参与采集 0停用',
  `sort`             INT             NOT NULL DEFAULT 0      COMMENT '显示排序',
  `source`           VARCHAR(16)     NOT NULL DEFAULT 'manual' COMMENT '来源 manual手工 contract契约导入',
  `contract_version` VARCHAR(16)     NULL                    COMMENT '来源契约文档版本',
  `remark`           VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`       DATETIME        NULL                    COMMENT '软删除时间(契约重导入时旧映射软删)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_point_identifier` (`point_id`, `identifier`)
) ENGINE = InnoDB COMMENT = '采集点属性映射(对接规范identifier字典运行时形式)';

CREATE TABLE IF NOT EXISTS `machine_document` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `machine_id`  BIGINT UNSIGNED NOT NULL                COMMENT '机床 machine.id',
  `doc_type`    TINYINT         NOT NULL DEFAULT 4      COMMENT '类型 1说明书 2图纸 3证书 4其他',
  `name`        VARCHAR(128)    NOT NULL                COMMENT '文档名称(如 FANUC-0i 维修手册)',
  `file_name`   VARCHAR(128)    NOT NULL                COMMENT '原始文件名',
  `file_path`   VARCHAR(255)    NOT NULL                COMMENT '存储路径/对象存储key(元数据入库,文件存磁盘)',
  `file_size`   INT             NULL                    COMMENT '文件大小字节',
  `mime_type`   VARCHAR(64)     NULL                    COMMENT 'MIME类型',
  `uploader_user_id` BIGINT UNSIGNED NULL                   COMMENT '上传人 sys_user.id',
  `remark`      VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`  DATETIME        NULL                    COMMENT '软删除时间(仅列表隐藏,文件保留可恢复)',
  PRIMARY KEY (`id`),
  KEY `idx_machine_type` (`machine_id`, `doc_type`)
) ENGINE = InnoDB COMMENT = '设备文档(按机床归档说明书/图纸/证书等资料,台账的文档维度)';

-- =====================================================================
-- 3. 告警：平台只负责写，monitor 负责全部处理闭环
-- =====================================================================

CREATE TABLE IF NOT EXISTS `alarm_rule` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`        VARCHAR(64)     NOT NULL                COMMENT '规则名称',
  `point_id`    BIGINT UNSIGNED NOT NULL                COMMENT '采集点 collect_point.id',
  `identifier`  VARCHAR(64)     NOT NULL                COMMENT '监控属性(仅数值属性)',
  `op`          TINYINT         NOT NULL                COMMENT '比较符 1> 2>= 3< 4<= 5=',
  `threshold`   DOUBLE          NOT NULL                COMMENT '阈值',
  `hysteresis`  DOUBLE          NULL                    COMMENT '回差(恢复条件,如>90报警,低于 90-回差 才恢复,防临界抖动)',
  `sustain_sec` INT             NOT NULL DEFAULT 0      COMMENT '持续时间秒 0=立即触发',
  `level`       TINYINT         NOT NULL DEFAULT 2      COMMENT '级别 1提示 2警告 3严重',
  `enabled`     TINYINT         NOT NULL DEFAULT 1      COMMENT '1启用 0停用',
  `remark`      VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at`  DATETIME        NULL                    COMMENT '软删除时间(历史告警仍引用规则id可追溯)',
  PRIMARY KEY (`id`),
  KEY `idx_point_identifier` (`point_id`, `identifier`)
) ENGINE = InnoDB COMMENT = '阈值告警规则(离线告警按report_cycle_sec自动判定无需配置)';

CREATE TABLE IF NOT EXISTS `alarm` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `alarm_no`        VARCHAR(32)     NOT NULL                COMMENT '告警编号 MON-YYYYMMDD-xxxx(应用层生成)',
  `machine_id`      BIGINT UNSIGNED NOT NULL                COMMENT '机床 machine.id',
  `machine_code`    VARCHAR(32)     NOT NULL                COMMENT '机床编号(快照冗余)',
  `machine_name`    VARCHAR(64)     NULL                    COMMENT '机床名称(快照冗余)',
  `point_id`        BIGINT UNSIGNED NULL                    COMMENT '采集点 collect_point.id',
  `device_id`       VARCHAR(32)     NOT NULL                COMMENT '平台设备ID',
  `source`          TINYINT         NOT NULL                COMMENT '来源 1设备报警(device_event) 2阈值 3离线',
  `event_id`        VARCHAR(64)     NULL                    COMMENT '平台事件标识(设备报警类)',
  `identifier`      VARCHAR(64)     NULL                    COMMENT '监控属性(阈值类,对应attribute_map)',
  `level`           TINYINT         NOT NULL DEFAULT 2      COMMENT '级别 1提示 2警告 3严重',
  `code`            VARCHAR(32)     NULL                    COMMENT '报警代码',
  `content`         VARCHAR(512)    NOT NULL                COMMENT '告警内容',
  `alarm_ts`        DATETIME        NOT NULL                COMMENT '告警发生时间(首次)',
  `last_alarm_ts`   DATETIME        NULL                    COMMENT '最近发生时间(静默窗口内重复报警刷新)',
  `occur_count`     INT             NOT NULL DEFAULT 1      COMMENT '发生次数(静默窗口内重复报警累加,不新建记录)',
  `dedup_key`       VARCHAR(128)    NOT NULL                COMMENT '去重键 设备报警:device_id:event_id:ts 阈值:device_id:rule{id}:触发时间点 离线:device_id:OFFLINE:判定时间点',
  `status`          TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1待处理 2已确认 3已处理 4已关闭',
  `confirm_user_id` BIGINT UNSIGNED NULL                    COMMENT '确认人 sys_user.id(系统内确认操作者)',
  `confirm_at`      DATETIME        NULL                    COMMENT '确认时间',
  `resolve_name`    VARCHAR(32)     NULL                    COMMENT '处理人姓名(手动填写,现场维修经手人非系统用户)',
  `resolve_at`      DATETIME        NULL                    COMMENT '处理时间',
  `resolve_remark`  VARCHAR(512)    NULL                    COMMENT '处理说明',
  `created_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_alarm_no` (`alarm_no`),
  UNIQUE KEY `uk_dedup` (`dedup_key`),
  KEY `idx_machine_ts` (`machine_id`, `alarm_ts`),
  KEY `idx_status` (`status`),
  KEY `idx_source_level` (`source`, `level`)
) ENGINE = InnoDB COMMENT = '告警记录(去重键兜底:平台侧保证事件ts与内容稳定不重复;静默窗口秒数见sys_config alarm.silence_window_sec,窗口内同设备同代码重复报警只累加occur_count,严重级别不静默)';

CREATE TABLE IF NOT EXISTS `alarm_record` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `alarm_id`    BIGINT UNSIGNED NOT NULL                COMMENT '告警 alarm.id',
  `action`      TINYINT         NOT NULL                COMMENT '动作 1确认 2处理 3关闭 4自动恢复',
  `operator_user_id` BIGINT UNSIGNED NULL                   COMMENT '操作人 sys_user.id NULL=系统',
  `remark`      VARCHAR(512)    NULL                    COMMENT '备注',
  `created_at`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_alarm` (`alarm_id`)
) ENGINE = InnoDB COMMENT = '告警处理留痕(append-only)';

-- =====================================================================
-- 4. 系统支撑
-- =====================================================================

CREATE TABLE IF NOT EXISTS `sys_config` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `config_key`   VARCHAR(64)     NOT NULL                COMMENT '参数键(如 alarm.silence_window_sec)',
  `config_value` VARCHAR(255)    NOT NULL                COMMENT '参数值',
  `description`  VARCHAR(255)    NULL                    COMMENT '参数说明',
  `updated_by_user_id` BIGINT UNSIGNED NULL                   COMMENT '最后修改人 sys_user.id',
  `created_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_key` (`config_key`)
) ENGINE = InnoDB COMMENT = '系统参数配置(运行可调参数,避免写死代码)';

CREATE TABLE IF NOT EXISTS `sys_dict_type` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`       VARCHAR(64)     NOT NULL                COMMENT '字典名称(如 设备文档类型)',
  `type`       VARCHAR(64)     NOT NULL                COMMENT '字典键(如 document.doc_type,业务表枚举字段引用)',
  `status`     TINYINT         NOT NULL DEFAULT 1      COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted_at` DATETIME        NULL                    COMMENT '软删除时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_type` (`type`)
) ENGINE = InnoDB COMMENT = '字典类型(枚举字典的分组定义)';

CREATE TABLE IF NOT EXISTS `sys_dict_data` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `dict_type`  VARCHAR(64)     NOT NULL                COMMENT '所属字典键 sys_dict_type.type',
  `label`      VARCHAR(64)     NOT NULL                COMMENT '显示标签(如 说明书)',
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
) ENGINE = InnoDB COMMENT = '字典数据(枚举值与显示标签,界面下拉/翻译的数据来源)';

CREATE TABLE IF NOT EXISTS `tsdb_cursor` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `channel`    VARCHAR(32)     NOT NULL                COMMENT '轮询通道 event设备事件 telemetry遥测快照',
  `cursor_ts`  DATETIME(3)     NOT NULL                COMMENT '已消费水位(最后一条记录时间,毫秒精度)',
  `remark`     VARCHAR(255)    NULL                    COMMENT '备注',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_channel` (`channel`)
) ENGINE = InnoDB COMMENT = 'TDengine轮询水位表(对接规范§5事件增量轮询的配套,崩溃重启后从水位续扫)';

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  `operator_user_id` BIGINT UNSIGNED NULL                   COMMENT '操作人 sys_user.id NULL=系统',
  `action`     VARCHAR(64)     NOT NULL                COMMENT '动作(模块.动作 如 machine.create)',
  `target`     VARCHAR(64)     NULL                    COMMENT '操作对象标识',
  `detail`     VARCHAR(512)    NULL                    COMMENT '变更摘要',
  `ip`         VARCHAR(45)     NULL                    COMMENT '来源IP(兼容IPv6)',
  `created_at` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_operator_time` (`operator_user_id`, `created_at`),
  KEY `idx_action` (`action`)
) ENGINE = InnoDB COMMENT = '审计日志(append-only)';

-- =====================================================================
-- 5. 初始化数据（可选，密码摘要请替换为实际 bcrypt 输出）
-- =====================================================================

-- 默认管理员（密码摘要为占位，上线前必须重置）
INSERT INTO `sys_user` (`username`, `password_hash`, `display_name`, `role`, `remark`)
VALUES ('admin', '$2b$10$REPLACE_ME_WITH_REAL_BCRYPT_HASH', '系统管理员', 1, '初始账号，上线前修改密码')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

-- 运行参数默认值（均可在线调整，与代码内默认值保持一致）
INSERT INTO `sys_config` (`config_key`, `config_value`, `description`) VALUES
  ('alarm.offline_multiplier',   '2',    '离线判定阈值 = 采集点report_cycle_sec × 此倍数'),
  ('alarm.silence_window_sec',   '300',  '告警静默窗口秒数,窗口内同设备同代码重复报警只累加计数'),
  ('alarm.critical_silence',     '0',    '严重级别是否静默 0不静默 1静默'),
  ('alarm.no_prefix',            'MON',  '告警编号前缀')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

-- 字典预置（枚举值与各表 TINYINT 注释保持一致，可在界面维护）
INSERT INTO `sys_dict_type` (`name`, `type`, `remark`) VALUES
  ('设备文档类型', 'document.doc_type',   'machine_document.doc_type'),
  ('机床资产状态', 'machine.asset_status', 'machine.asset_status 与 machine_status_log'),
  ('告警级别',     'alarm.level',          'alarm.level')
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;

INSERT INTO `sys_dict_data` (`dict_type`, `label`, `value`, `sort`) VALUES
  ('document.doc_type',    '说明书', '1', 1),
  ('document.doc_type',    '图纸',   '2', 2),
  ('document.doc_type',    '证书',   '3', 3),
  ('document.doc_type',    '其他',   '4', 4),
  ('machine.asset_status', '在用',   '1', 1),
  ('machine.asset_status', '停用',   '2', 2),
  ('machine.asset_status', '维修中', '3', 3),
  ('machine.asset_status', '报废',   '4', 4),
  ('alarm.level',          '提示',   '1', 1),
  ('alarm.level',          '警告',   '2', 2),
  ('alarm.level',          '严重',   '3', 3)
ON DUPLICATE KEY UPDATE `updated_at` = `updated_at`;
