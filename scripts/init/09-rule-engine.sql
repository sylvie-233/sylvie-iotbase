-- M6+ 规则引擎升级：多条件 / 动作 / 作用域 / 执行记录
SET NAMES utf8mb4;

-- 兼容已有 iot_alarm_rule：一次性补齐规则引擎字段
SET @has_conditions = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_alarm_rule'
    AND COLUMN_NAME = 'conditions'
);
SET @ddl = IF(
  @has_conditions = 0,
  'ALTER TABLE iot_alarm_rule
     ADD COLUMN conditions JSON DEFAULT NULL,
     ADD COLUMN condition_logic VARCHAR(8) NOT NULL DEFAULT ''AND'',
     ADD COLUMN actions JSON DEFAULT NULL,
     ADD COLUMN scope_tags JSON DEFAULT NULL,
     ADD COLUMN scope_group_id BIGINT UNSIGNED DEFAULT NULL,
     ADD COLUMN for_seconds INT NOT NULL DEFAULT 0,
     ADD COLUMN hit_count BIGINT NOT NULL DEFAULT 0,
     ADD COLUMN last_triggered_at DATETIME DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS iot_rule_execution (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_id BIGINT UNSIGNED NOT NULL,
  device_pk BIGINT UNSIGNED NOT NULL,
  device_id VARCHAR(32) NOT NULL,
  trigger_type VARCHAR(16) NOT NULL,
  matched TINYINT NOT NULL DEFAULT 1,
  detail JSON DEFAULT NULL,
  actions JSON DEFAULT NULL,
  action_result JSON DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_rule_time (rule_id, id),
  KEY idx_device (device_pk)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '规则执行记录';
