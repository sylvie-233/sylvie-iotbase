-- 历史遥测数据导入权限（幂等）
INSERT INTO sys_permission (code, name, group_name, description)
VALUES ('telemetry:import', '导入遥测数据', '数据', '批量导入历史遥测 CSV，不回放告警与在线状态')
AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

-- 超级管理员与内置管理员角色
INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
CROSS JOIN sys_permission p
WHERE r.code = 'admin' AND p.code = 'telemetry:import';

-- 运维工程师
INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code = 'telemetry:import'
WHERE r.code = 'operator';
