-- M3 设备管理与设备影子
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_device (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  device_id VARCHAR(32) NOT NULL COMMENT '全局唯一，MQTT clientId',
  device_name VARCHAR(64) NOT NULL,
  secret_hash CHAR(64) NOT NULL COMMENT 'sha256(deviceSecret)',
  status VARCHAR(16) NOT NULL DEFAULT 'inactive' COMMENT 'inactive / online / offline / disabled',
  tags JSON DEFAULT NULL,
  remark VARCHAR(255) DEFAULT NULL,
  firmware_version VARCHAR(64) DEFAULT NULL,
  last_seen_at DATETIME DEFAULT NULL,
  last_ip VARCHAR(64) DEFAULT NULL,
  group_id BIGINT UNSIGNED DEFAULT NULL COMMENT '所属设备分组',
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_device_id (device_id),
  KEY idx_product_id (product_id),
  KEY idx_status (status),
  KEY idx_last_seen_at (last_seen_at),
  KEY idx_group_id (group_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '设备';

CREATE TABLE IF NOT EXISTS iot_device_shadow (
  device_pk BIGINT UNSIGNED NOT NULL,
  desired JSON DEFAULT NULL,
  reported JSON DEFAULT NULL,
  version INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (device_pk)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '设备影子';
