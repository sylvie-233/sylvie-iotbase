-- 运营报表权限（幂等）
INSERT INTO sys_permission (code, name, group_name, description)
VALUES ('report:view', '查看运营报表', '数据', '查看设备、消息与告警运营报表并导出')
AS new
ON DUPLICATE KEY UPDATE name = new.name, group_name = new.group_name, description = new.description;

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
CROSS JOIN sys_permission p
WHERE r.code = 'admin' AND p.code = 'report:view';

INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM sys_role r
JOIN sys_permission p ON p.code = 'report:view'
WHERE r.code IN ('operator', 'viewer');
