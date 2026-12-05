-- M6+ 告警通知渠道（通用 Webhook / 企业微信 / 钉钉 / 飞书）
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS sys_notify_channel (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  channel_type VARCHAR(16) NOT NULL DEFAULT 'generic' COMMENT 'generic / wecom / dingtalk / feishu',
  webhook_url VARCHAR(512) NOT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_channel_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '告警通知渠道';
