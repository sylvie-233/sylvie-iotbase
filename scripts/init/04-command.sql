-- M5 指令下发日志
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_command_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  device_pk BIGINT UNSIGNED NOT NULL,
  device_id VARCHAR(32) NOT NULL,
  product_key VARCHAR(32) NOT NULL,
  command_type VARCHAR(16) NOT NULL COMMENT 'service / property_set',
  identifier VARCHAR(64) NOT NULL,
  request_id VARCHAR(48) NOT NULL,
  payload JSON DEFAULT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' COMMENT 'pending / sent / success / failed / timeout',
  result JSON DEFAULT NULL,
  error VARCHAR(500) DEFAULT NULL,
  sent_at DATETIME DEFAULT NULL,
  replied_at DATETIME DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_request_id (request_id),
  KEY idx_device_pk (device_pk),
  KEY idx_status (status),
  KEY idx_created_at (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '设备指令下发日志';
