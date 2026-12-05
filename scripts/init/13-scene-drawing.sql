-- M15+ 场景平面图绘制数据（墙体 / 房间）
SET NAMES utf8mb4;

SET @has_drawing = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_scene'
    AND COLUMN_NAME = 'drawing_data'
);
SET @ddl = IF(
  @has_drawing = 0,
  'ALTER TABLE iot_scene ADD COLUMN drawing_data JSON DEFAULT NULL COMMENT ''墙体/房间绘制数据''',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
