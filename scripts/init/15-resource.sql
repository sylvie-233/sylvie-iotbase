-- M17 资源库：设备模板 / 部件库 / 素材库
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_device_template (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  category VARCHAR(64) DEFAULT NULL,
  icon VARCHAR(32) DEFAULT NULL,
  description VARCHAR(500) DEFAULT NULL,
  thing_model JSON NOT NULL,
  default_tags JSON DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_template_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '设备模板（可一键创建产品）';

CREATE TABLE IF NOT EXISTS iot_thing_part (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  category VARCHAR(64) DEFAULT NULL,
  kind ENUM('property', 'service', 'event') NOT NULL,
  identifier VARCHAR(64) NOT NULL,
  definition JSON NOT NULL,
  description VARCHAR(500) DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_part_kind_identifier (kind, identifier),
  KEY idx_part_category (category)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '物模型部件库（属性 / 服务 / 事件）';

CREATE TABLE IF NOT EXISTS iot_asset (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  kind VARCHAR(32) NOT NULL DEFAULT 'image',
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
  data_url MEDIUMTEXT NOT NULL,
  description VARCHAR(500) DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_asset_kind (kind)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '素材库（图片 data URL）';

-- 权限点：资源库
INSERT INTO sys_permission (code, name, group_name, description)
VALUES
  ('resource:view', '查看资源库', '资源', '查看设备模板、部件与素材'),
  ('resource:manage', '管理资源库', '资源', '创建设备模板、部件与素材') AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('resource:view', 'resource:manage')
WHERE r.code = 'admin';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('resource:view', 'resource:manage')
WHERE r.code = 'operator';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('resource:view')
WHERE r.code = 'viewer';
