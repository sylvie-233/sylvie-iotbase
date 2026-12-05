-- M7 系统配置
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS sys_config (
  config_key VARCHAR(64) NOT NULL,
  config_value JSON NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (config_key)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '系统参数';

INSERT INTO sys_config (config_key, config_value, description)
VALUES
  ('platform.name', '"Sylvie IoTBase"', '平台名称（控制台展示）'),
  ('platform.timezone', '"Asia/Shanghai"', '平台统一时区'),
  ('mqtt.broker', '"mqtt://localhost:1883"', '接入 Broker 地址（展示用）'),
  ('message.retention_days', '30', '消息日志保留天数（策略说明）'),
  ('device.offline_threshold_minutes', '5', '设备离线判定阈值（分钟）'),
  ('telemetry.default_range', '"1h"', '遥测默认查询区间'),
  ('alarm.webhook_url', '""', '告警 Webhook 通知地址（POST JSON，留空关闭）')
ON DUPLICATE KEY UPDATE config_key = config_key;
