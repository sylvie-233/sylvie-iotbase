-- M3+ 设备分组（按业务 / 区域 / 产线划分，支持筛选与批量操作）
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_device_group (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_group_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '设备分组';

-- 兼容已有 iot_device 表：幂等添加 group_id 列与索引（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS）
SET @has_group_col = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_device'
    AND COLUMN_NAME = 'group_id'
);
SET @ddl = IF(
  @has_group_col = 0,
  'ALTER TABLE iot_device ADD COLUMN group_id BIGINT UNSIGNED DEFAULT NULL, ADD KEY idx_group_id (group_id)',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
