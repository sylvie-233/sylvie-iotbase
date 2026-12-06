-- AI 开放 MCP 服务的 API Key
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_ai_api_key (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash CHAR(64) NOT NULL,
  scopes JSON DEFAULT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  expires_at DATETIME DEFAULT NULL,
  last_used_at DATETIME DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_api_key_hash (key_hash),
  KEY idx_ai_api_key_prefix (key_prefix)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 开放 MCP API Key';
