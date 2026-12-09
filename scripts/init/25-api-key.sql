-- 开放 API Key（幂等）
CREATE TABLE IF NOT EXISTS sys_api_key (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash CHAR(64) NOT NULL,
  scopes JSON NOT NULL,
  rate_per_minute INT NOT NULL DEFAULT 60,
  rate_per_day INT NOT NULL DEFAULT 10000,
  enabled TINYINT NOT NULL DEFAULT 1,
  expires_at DATETIME DEFAULT NULL,
  last_used_at DATETIME DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_key_hash (key_hash),
  KEY idx_key_prefix (key_prefix)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '开放 API Key';

INSERT INTO sys_permission (code, name, group_name, description)
VALUES ('apikey:view', '查看 API Key', '开放集成', '查看开放 API Key 列表'),
       ('apikey:manage', '管理 API Key', '开放集成', '创建与撤销开放 API Key')
AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
CROSS JOIN sys_permission p
WHERE r.code = 'admin' AND p.code IN ('apikey:view', 'apikey:manage');

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('apikey:view', 'apikey:manage')
WHERE r.code = 'operator';
