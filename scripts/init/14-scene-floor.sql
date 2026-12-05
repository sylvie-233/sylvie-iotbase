-- M15+ 场景楼层分组（同组场景作为建筑的不同楼层切换）
SET NAMES utf8mb4;

SET @has_group = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_scene'
    AND COLUMN_NAME = 'group_name'
);
SET @ddl = IF(
  @has_group = 0,
  'ALTER TABLE iot_scene ADD COLUMN group_name VARCHAR(64) DEFAULT NULL COMMENT ''建筑/楼层分组''',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_floor = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_scene'
    AND COLUMN_NAME = 'floor_no'
);
SET @ddl = IF(
  @has_floor = 0,
  'ALTER TABLE iot_scene ADD COLUMN floor_no INT NOT NULL DEFAULT 1 COMMENT ''楼层序号''',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_idx = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_scene'
    AND INDEX_NAME = 'idx_scene_group'
);
SET @ddl = IF(
  @has_idx = 0,
  'ALTER TABLE iot_scene ADD KEY idx_scene_group (group_name)',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
