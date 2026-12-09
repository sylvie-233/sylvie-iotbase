-- 外部 Webhook 订阅与投递日志（幂等）
CREATE TABLE IF NOT EXISTS sys_webhook (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  url VARCHAR(512) NOT NULL,
  secret_enc VARCHAR(512) DEFAULT NULL,
  events JSON NOT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  description VARCHAR(255) DEFAULT NULL,
  last_status INT DEFAULT NULL,
  last_error VARCHAR(500) DEFAULT NULL,
  last_delivered_at DATETIME DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_enabled (enabled)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '外部 Webhook 订阅';

CREATE TABLE IF NOT EXISTS sys_webhook_delivery (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  webhook_id BIGINT UNSIGNED NOT NULL,
  delivery_id VARCHAR(64) NOT NULL,
  event VARCHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL COMMENT 'success / failed',
  http_status INT DEFAULT NULL,
  attempts INT NOT NULL DEFAULT 1,
  duration_ms INT NOT NULL DEFAULT 0,
  request JSON DEFAULT NULL,
  response VARCHAR(1000) DEFAULT NULL,
  error VARCHAR(500) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_delivery_id (delivery_id),
  KEY idx_webhook_time (webhook_id, id),
  KEY idx_event_time (event, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'Webhook 投递记录';

INSERT INTO sys_permission (code, name, group_name, description)
VALUES ('webhook:view', '查看 Webhook', '开放集成', '查看 Webhook 配置与投递记录'),
       ('webhook:manage', '管理 Webhook', '开放集成', '创建、编辑、测试与删除 Webhook')
AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
CROSS JOIN sys_permission p
WHERE r.code = 'admin' AND p.code IN ('webhook:view', 'webhook:manage');

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('webhook:view', 'webhook:manage')
WHERE r.code = 'operator';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code = 'webhook:view'
WHERE r.code = 'viewer';
