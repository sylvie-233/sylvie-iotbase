-- M25 数字孪生只读分享链接
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iot_scene_share (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scene_id BIGINT UNSIGNED NOT NULL,
  token VARCHAR(48) NOT NULL,
  name VARCHAR(64) DEFAULT NULL,
  expires_at DATETIME DEFAULT NULL,
  created_by BIGINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_scene_share_token (token),
  KEY idx_scene_share_scene (scene_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '场景只读分享链接';
