-- M6+ 规则版本快照
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_rule_version (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_id BIGINT UNSIGNED NOT NULL,
  version INT NOT NULL,
  snapshot JSON NOT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rule_version (rule_id, version),
  KEY idx_rule_time (rule_id, version DESC)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '规则版本快照';
