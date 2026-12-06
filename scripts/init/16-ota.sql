-- M20 OTA 固件升级：固件包 / 升级任务 / 设备进度
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_firmware (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  version VARCHAR(64) NOT NULL,
  title VARCHAR(128) NOT NULL,
  description VARCHAR(500) DEFAULT NULL,
  file_name VARCHAR(255) NOT NULL,
  storage_path VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128) NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  checksum VARCHAR(64) NOT NULL,
  status ENUM('active', 'archived') NOT NULL DEFAULT 'active',
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_firmware_product_version (product_id, version),
  KEY idx_firmware_product (product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'OTA 固件包';

CREATE TABLE IF NOT EXISTS iot_ota_task (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  firmware_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  target_type ENUM('product', 'device') NOT NULL DEFAULT 'product',
  target_desc VARCHAR(255) DEFAULT NULL,
  status ENUM('pending', 'running', 'success', 'failed', 'partial', 'canceled')
    NOT NULL DEFAULT 'pending',
  total_devices INT NOT NULL DEFAULT 0,
  success_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  pending_count INT NOT NULL DEFAULT 0,
  rollback_task_id BIGINT UNSIGNED DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  started_at DATETIME DEFAULT NULL,
  finished_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ota_task_status (status),
  KEY idx_ota_task_firmware (firmware_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'OTA 升级任务';

CREATE TABLE IF NOT EXISTS iot_ota_task_device (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id BIGINT UNSIGNED NOT NULL,
  device_pk BIGINT UNSIGNED NOT NULL,
  device_id VARCHAR(32) NOT NULL,
  device_name VARCHAR(64) NOT NULL,
  product_key VARCHAR(32) NOT NULL,
  previous_version VARCHAR(64) DEFAULT NULL,
  previous_firmware_id BIGINT UNSIGNED DEFAULT NULL,
  status ENUM('pending', 'dispatched', 'downloading', 'installing', 'success', 'failed', 'timeout', 'skipped')
    NOT NULL DEFAULT 'pending',
  progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  error VARCHAR(500) DEFAULT NULL,
  dispatched_at DATETIME DEFAULT NULL,
  finished_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ota_task_device (task_id, device_pk),
  KEY idx_ota_device_status (task_id, status),
  KEY idx_ota_device_pk (device_pk, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'OTA 任务设备明细';

INSERT INTO sys_permission (code, name, group_name, description)
VALUES
  ('ota:view', '查看固件升级', 'OTA', '查看固件包与升级任务'),
  ('ota:manage', '管理固件升级', 'OTA', '上传固件、创建 / 重试 / 回滚升级任务') AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('ota:view', 'ota:manage')
WHERE r.code = 'admin';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('ota:view', 'ota:manage')
WHERE r.code = 'operator';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code = 'ota:view'
WHERE r.code = 'viewer';
