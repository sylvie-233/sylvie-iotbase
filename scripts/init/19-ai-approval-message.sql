-- 补充 AI 确认记录与助手消息的关联（兼容已执行过 18-ai.sql 的环境）
SET NAMES utf8mb4;

SET @has_message_id := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'iot_ai_approval'
    AND COLUMN_NAME = 'message_id'
);
SET @alter_sql := IF(
  @has_message_id = 0,
  'ALTER TABLE iot_ai_approval ADD COLUMN message_id BIGINT UNSIGNED DEFAULT NULL AFTER conversation_id',
  'SELECT 1'
);
PREPARE alter_stmt FROM @alter_sql;
EXECUTE alter_stmt;
DEALLOCATE PREPARE alter_stmt;
