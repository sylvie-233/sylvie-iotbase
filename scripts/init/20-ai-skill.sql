-- AI Skill：可复用的提示词 + 工具组合，供 Agent 引用
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_ai_skill (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  category VARCHAR(64) DEFAULT NULL,
  description VARCHAR(255) DEFAULT NULL,
  prompt TEXT NOT NULL,
  tool_keys JSON DEFAULT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_skill_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI Skill（提示词 + 工具集）';

SET @has_skill_ids := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_ai_agent'
    AND COLUMN_NAME = 'skill_ids'
);
SET @alter_skill_sql := IF(
  @has_skill_ids = 0,
  'ALTER TABLE iot_ai_agent ADD COLUMN skill_ids JSON DEFAULT NULL AFTER tool_keys',
  'SELECT 1'
);
PREPARE skill_stmt FROM @alter_skill_sql;
EXECUTE skill_stmt;
DEALLOCATE PREPARE skill_stmt;

INSERT IGNORE INTO iot_ai_skill (name, category, description, prompt, tool_keys, enabled)
VALUES
  ('设备巡检', '运维', '检查设备在线率、最新遥测与未清除告警',
   '执行设备巡检：先列出设备与状态，重点检查离线/未激活设备；查询关键设备最新遥测与未清除告警，最后给出风险排序和处理建议。',
   '["list_devices","get_device","get_device_latest","query_device_telemetry","list_active_alarms"]', 1),
  ('告警分析', '告警', '分析告警分布、规则命中与处置建议',
   '分析告警时：汇总未清除告警的数量、级别与设备分布，关联规则与设备信息，指出可能的根因并给出处置顺序；不要编造不存在的告警。',
   '["list_active_alarms","list_alarm_rules","get_device","list_devices"]', 1),
  ('设备控制', '控制', '在用户确认后下发服务调用或属性设置',
   '执行设备控制前必须说明设备、目标动作、在线状态与影响；用户明确确认后才调用控制工具；设备离线时说明期望值会延迟生效。',
   '["get_device","send_device_service","set_device_property"]', 1);
