-- M6+ 规则可视化编排布局
SET NAMES utf8mb4;

SET @has_graph = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_alarm_rule'
    AND COLUMN_NAME = 'graph'
);
SET @ddl = IF(
  @has_graph = 0,
  'ALTER TABLE iot_alarm_rule ADD COLUMN graph JSON DEFAULT NULL COMMENT ''可视化编排布局''',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
