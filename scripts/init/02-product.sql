-- M2 物模型与产品
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_product (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_key VARCHAR(32) NOT NULL,
  name VARCHAR(64) NOT NULL,
  category VARCHAR(64) DEFAULT NULL,
  description VARCHAR(500) DEFAULT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'dev' COMMENT 'dev / published / disabled',
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_product_key (product_key),
  KEY idx_status (status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '产品（设备类型）';

CREATE TABLE IF NOT EXISTS iot_thing_model (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(16) NOT NULL COMMENT 'property / service / event',
  identifier VARCHAR(64) NOT NULL,
  name VARCHAR(64) NOT NULL,
  data_type VARCHAR(16) DEFAULT NULL,
  access_mode VARCHAR(8) DEFAULT NULL,
  event_level VARCHAR(16) DEFAULT NULL,
  call_type VARCHAR(16) DEFAULT NULL,
  specs JSON DEFAULT NULL,
  input_schema JSON DEFAULT NULL,
  output_schema JSON DEFAULT NULL,
  description VARCHAR(500) DEFAULT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_product_kind_identifier (product_id, kind, identifier),
  KEY idx_product_id (product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '物模型定义（属性 / 服务 / 事件）';
