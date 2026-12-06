-- M26 AI 能力：模型 / Agent / 知识库 / 对话 / MCP / 审计
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_ai_model (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  provider ENUM('deepseek', 'openai', 'custom') NOT NULL DEFAULT 'custom',
  base_url VARCHAR(255) NOT NULL,
  model VARCHAR(128) NOT NULL,
  api_key_encrypted TEXT DEFAULT NULL,
  temperature DECIMAL(3, 2) NOT NULL DEFAULT 0.30,
  max_tokens INT NOT NULL DEFAULT 1024,
  enabled TINYINT NOT NULL DEFAULT 1,
  is_default TINYINT NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_model_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 模型配置';

CREATE TABLE IF NOT EXISTS iot_ai_knowledge_base (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  document_count INT NOT NULL DEFAULT 0,
  chunk_count INT NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_kb_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 知识库';

CREATE TABLE IF NOT EXISTS iot_ai_document (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  knowledge_base_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(128) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  chunk_count INT NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_doc_kb (knowledge_base_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 知识库文档';

CREATE TABLE IF NOT EXISTS iot_ai_chunk (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  knowledge_base_id BIGINT UNSIGNED NOT NULL,
  document_id BIGINT UNSIGNED NOT NULL,
  idx INT NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  tokens JSON DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_chunk_kb (knowledge_base_id),
  KEY idx_ai_chunk_doc (document_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 知识库切块';

CREATE TABLE IF NOT EXISTS iot_ai_agent (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  system_prompt TEXT NOT NULL,
  model_id BIGINT UNSIGNED NOT NULL,
  tool_keys JSON DEFAULT NULL,
  mcp_server_ids JSON DEFAULT NULL,
  knowledge_base_id BIGINT UNSIGNED DEFAULT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_agent_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI Agent';

CREATE TABLE IF NOT EXISTS iot_ai_conversation (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  agent_id BIGINT UNSIGNED DEFAULT NULL,
  title VARCHAR(128) NOT NULL DEFAULT '新对话',
  status ENUM('active', 'waiting_approval', 'archived') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_conv_user (user_id, updated_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 对话';

CREATE TABLE IF NOT EXISTS iot_ai_message (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  role ENUM('system', 'user', 'assistant', 'tool') NOT NULL,
  content MEDIUMTEXT DEFAULT NULL,
  tool_calls JSON DEFAULT NULL,
  citations JSON DEFAULT NULL,
  tool_call_id VARCHAR(64) DEFAULT NULL,
  tool_name VARCHAR(128) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_msg_conv (conversation_id, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 对话消息';

CREATE TABLE IF NOT EXISTS iot_ai_approval (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  message_id BIGINT UNSIGNED DEFAULT NULL,
  summary VARCHAR(255) NOT NULL,
  tool_calls JSON NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  requested_by BIGINT UNSIGNED DEFAULT NULL,
  decided_by BIGINT UNSIGNED DEFAULT NULL,
  decided_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_approval_conv (conversation_id, status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 高风险操作确认';

CREATE TABLE IF NOT EXISTS iot_ai_mcp_server (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  transport ENUM('sse', 'http') NOT NULL DEFAULT 'http',
  url VARCHAR(512) NOT NULL,
  api_key_encrypted TEXT DEFAULT NULL,
  headers JSON DEFAULT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ai_mcp_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'MCP 服务器';

CREATE TABLE IF NOT EXISTS iot_ai_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED DEFAULT NULL,
  username VARCHAR(64) DEFAULT NULL,
  action VARCHAR(64) NOT NULL,
  conversation_id BIGINT UNSIGNED DEFAULT NULL,
  tool_key VARCHAR(128) DEFAULT NULL,
  args JSON DEFAULT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ok',
  error VARCHAR(500) DEFAULT NULL,
  duration_ms INT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_audit_created (created_at),
  KEY idx_ai_audit_conv (conversation_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = 'AI 操作审计';

INSERT INTO sys_permission (code, name, group_name, description)
VALUES
  ('ai:view', '查看 AI 能力', 'AI', '查看 AI 对话、模型、Agent、知识库与审计'),
  ('ai:chat', '使用 AI 对话', 'AI', '与 AI 对话并执行有权限的工具'),
  ('ai:manage', '管理 AI 能力', 'AI', '维护模型、Agent、知识库、MCP 与密钥') AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('ai:view', 'ai:chat', 'ai:manage')
WHERE r.code = 'admin';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('ai:view', 'ai:chat')
WHERE r.code = 'operator';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN ('ai:view', 'ai:chat')
WHERE r.code = 'viewer';
