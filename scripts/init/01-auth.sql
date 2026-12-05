-- M1 认证与 RBAC：用户、角色、权限点、审计日志
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS sys_user (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(64) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(64) NOT NULL,
  email VARCHAR(128) DEFAULT NULL,
  phone VARCHAR(32) DEFAULT NULL,
  status TINYINT NOT NULL DEFAULT 1 COMMENT '1 启用 / 0 停用',
  is_super_admin TINYINT NOT NULL DEFAULT 0,
  last_login_at DATETIME DEFAULT NULL,
  last_login_ip VARCHAR(64) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_username (username)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '平台用户';

CREATE TABLE IF NOT EXISTS sys_role (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(64) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  is_builtin TINYINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '角色';

CREATE TABLE IF NOT EXISTS sys_permission (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(64) NOT NULL,
  group_name VARCHAR(64) NOT NULL DEFAULT '通用',
  description VARCHAR(255) DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '权限点';

CREATE TABLE IF NOT EXISTS sys_user_role (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, role_id),
  KEY idx_role_id (role_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '用户角色关系';

CREATE TABLE IF NOT EXISTS sys_role_permission (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  KEY idx_permission_id (permission_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '角色权限关系';

CREATE TABLE IF NOT EXISTS sys_audit_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED DEFAULT NULL,
  username VARCHAR(64) DEFAULT NULL,
  action VARCHAR(64) NOT NULL,
  resource VARCHAR(64) NOT NULL,
  resource_id VARCHAR(64) DEFAULT NULL,
  method VARCHAR(8) NOT NULL,
  path VARCHAR(255) NOT NULL,
  status INT NOT NULL,
  ip VARCHAR(64) DEFAULT NULL,
  user_agent VARCHAR(255) DEFAULT NULL,
  detail JSON DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_created_at (created_at),
  KEY idx_user_id (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '操作审计日志';

-- 权限点
INSERT INTO sys_permission (code, name, group_name, description)
VALUES
  ('dashboard:view', '查看平台概览', '总览', '查看平台概览与监控指标'),
  ('product:view', '查看产品', '物模型', '查看产品与物模型'),
  ('product:create', '创建产品', '物模型', '创建产品'),
  ('product:update', '编辑产品', '物模型', '修改产品与物模型'),
  ('product:delete', '删除产品', '物模型', '删除产品'),
  ('device:view', '查看设备', '设备', '查看设备列表与详情'),
  ('device:create', '注册设备', '设备', '创建 / 批量导入设备'),
  ('device:update', '编辑设备', '设备', '修改设备信息、启停、密钥重置'),
  ('device:delete', '删除设备', '设备', '删除设备'),
  ('device:command', '下发指令', '设备', '调用服务与设置属性'),
  ('telemetry:view', '查看遥测数据', '数据', '查询设备历史遥测数据'),
  ('alarm:view', '查看告警', '告警', '查看告警规则与告警台账'),
  ('alarm:manage', '管理告警', '告警', '创建规则、确认与清除告警'),
  ('user:view', '查看用户', '权限', '查看用户列表'),
  ('user:manage', '管理用户', '权限', '创建 / 编辑 / 停用用户'),
  ('role:manage', '管理角色权限', '权限', '维护角色与权限点'),
  ('audit:view', '查看审计日志', '权限', '查看操作审计日志'),
  ('system:manage', '系统配置', '系统', '维护平台系统参数'),
  ('scene:view', '查看数字孪生', '数字孪生', '查看场景平面图与设备节点'),
  ('scene:manage', '编辑数字孪生', '数字孪生', '创建 / 编辑场景与设备布局') AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name;

-- 内置角色
INSERT INTO sys_role (code, name, description, is_builtin)
VALUES
  ('admin', '管理员', '拥有平台全部管理权限', 1),
  ('operator', '运维工程师', '设备运维、指令下发与告警处理', 1),
  ('viewer', '只读观察员', '仅查看平台数据', 1) AS new
ON DUPLICATE KEY UPDATE name = new.name, description = new.description, is_builtin = 1;

-- 角色权限
INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id FROM sys_role r CROSS JOIN sys_permission p WHERE r.code = 'admin';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN (
  'dashboard:view', 'product:view', 'device:view', 'device:update', 'device:command',
  'telemetry:view', 'alarm:view', 'alarm:manage', 'scene:view', 'scene:manage'
)
WHERE r.code = 'operator';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code IN (
  'dashboard:view', 'product:view', 'device:view', 'telemetry:view', 'alarm:view', 'scene:view'
)
WHERE r.code = 'viewer';

-- 初始管理员：admin / Admin@123456（scrypt）
INSERT IGNORE INTO sys_user (username, password_hash, name, status, is_super_admin)
VALUES (
  'admin',
  'scrypt$310911127fb057d096440073b8ace28a$290c5f4f42b6758f390209866000c7f12837b237775ed2d2ded093c85bc610a80d879acc59b8c9439a761685b790fd674bcf01390de6559f9d976b53c8a36287',
  '系统管理员',
  1,
  1
);

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id FROM sys_user u JOIN sys_role r ON r.code = 'admin' WHERE u.username = 'admin';
