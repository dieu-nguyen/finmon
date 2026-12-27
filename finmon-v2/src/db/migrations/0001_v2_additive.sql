-- finmon v2 additive schema (run once on existing v1 database)

CREATE TABLE IF NOT EXISTS `_finmon_v2_migration` (
  `name` varchar(64) NOT NULL PRIMARY KEY,
  `applied_at` datetime NOT NULL
);

ALTER TABLE `price_alert` ADD COLUMN `user_id` varchar(36) NULL;
ALTER TABLE `drawing` ADD COLUMN `user_id` varchar(36) NULL;
ALTER TABLE `chart_note` ADD COLUMN `user_id` varchar(36) NULL;
ALTER TABLE `pattern_def` ADD COLUMN `user_id` varchar(36) NULL;

CREATE INDEX `ix_price_alert_user` ON `price_alert` (`user_id`);
CREATE INDEX `ix_drawing_user_ticker` ON `drawing` (`user_id`, `ticker`);
CREATE INDEX `ix_chart_note_user_ticker` ON `chart_note` (`user_id`, `ticker`);
CREATE INDEX `ix_pattern_def_user` ON `pattern_def` (`user_id`);

CREATE TABLE IF NOT EXISTS `user` (
  `id` varchar(36) NOT NULL,
  `name` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `emailVerified` tinyint(1) NOT NULL DEFAULT 0,
  `image` varchar(512) NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  `role` enum('user','admin') NOT NULL DEFAULT 'user',
  `status` enum('active','deactivated') NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_email` (`email`)
);

CREATE TABLE IF NOT EXISTS `session` (
  `id` varchar(36) NOT NULL,
  `userId` varchar(36) NOT NULL,
  `token` varchar(255) NOT NULL,
  `expiresAt` datetime NOT NULL,
  `ipAddress` varchar(64) NULL,
  `userAgent` text NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `session_token` (`token`)
);

CREATE TABLE IF NOT EXISTS `account` (
  `id` varchar(36) NOT NULL,
  `userId` varchar(36) NOT NULL,
  `accountId` varchar(255) NOT NULL,
  `providerId` varchar(64) NOT NULL,
  `accessToken` text NULL,
  `refreshToken` text NULL,
  `accessTokenExpiresAt` datetime NULL,
  `refreshTokenExpiresAt` datetime NULL,
  `scope` text NULL,
  `idToken` text NULL,
  `password` text NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `verification` (
  `id` varchar(36) NOT NULL,
  `identifier` varchar(255) NOT NULL,
  `value` varchar(255) NOT NULL,
  `expiresAt` datetime NOT NULL,
  `createdAt` datetime NULL,
  `updatedAt` datetime NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `rateLimit` (
  `id` varchar(36) NOT NULL,
  `key` varchar(255) NOT NULL,
  `count` int NOT NULL DEFAULT 0,
  `lastRequest` bigint NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `plan` (
  `id` varchar(36) NOT NULL,
  `slug` varchar(64) NOT NULL,
  `name` varchar(128) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `plan_slug` (`slug`)
);

CREATE TABLE IF NOT EXISTS `plan_entitlement` (
  `id` int NOT NULL AUTO_INCREMENT,
  `plan_id` varchar(36) NOT NULL,
  `key` varchar(64) NOT NULL,
  `value` json NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plan_entitlement` (`plan_id`, `key`)
);

CREATE TABLE IF NOT EXISTS `user_plan` (
  `user_id` varchar(36) NOT NULL,
  `plan_id` varchar(36) NOT NULL,
  `since` datetime NOT NULL,
  PRIMARY KEY (`user_id`)
);

CREATE TABLE IF NOT EXISTS `feature_flag` (
  `key` varchar(64) NOT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT 1,
  `allowed_roles` json NOT NULL,
  `allowed_plans` json NOT NULL,
  PRIMARY KEY (`key`)
);

CREATE TABLE IF NOT EXISTS `app_config` (
  `key` varchar(64) NOT NULL,
  `value` json NOT NULL,
  `updated_at` datetime NOT NULL,
  `updated_by` varchar(36) NULL,
  PRIMARY KEY (`key`)
);

CREATE TABLE IF NOT EXISTS `job_run` (
  `id` int NOT NULL AUTO_INCREMENT,
  `job` varchar(32) NOT NULL,
  `trigger` varchar(16) NOT NULL,
  `as_of` date NULL,
  `started_at` datetime NOT NULL,
  `finished_at` datetime NULL,
  `status` varchar(16) NOT NULL,
  `message` text NOT NULL,
  `stats` json NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_job_run_job` (`job`)
);

CREATE TABLE IF NOT EXISTS `job_request` (
  `id` int NOT NULL AUTO_INCREMENT,
  `job` varchar(32) NOT NULL,
  `payload` json NOT NULL,
  `requested_by` varchar(36) NULL,
  `created_at` datetime NOT NULL,
  `picked_at` datetime NULL,
  `status` varchar(16) NOT NULL DEFAULT 'pending',
  PRIMARY KEY (`id`),
  KEY `ix_job_request_status` (`status`)
);

CREATE TABLE IF NOT EXISTS `admin_audit` (
  `id` int NOT NULL AUTO_INCREMENT,
  `actor_id` varchar(36) NOT NULL,
  `action` varchar(64) NOT NULL,
  `detail` json NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `user_watchlist_item` (
  `user_id` varchar(36) NOT NULL,
  `ticker` varchar(32) NOT NULL,
  `position` int NOT NULL DEFAULT 0,
  UNIQUE KEY `uq_user_watchlist` (`user_id`, `ticker`),
  KEY `ix_user_watchlist_user` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `user_page_note` (
  `user_id` varchar(36) NOT NULL,
  `ticker` varchar(32) NOT NULL,
  `body` text NOT NULL,
  `updated_at` datetime NOT NULL,
  UNIQUE KEY `uq_user_page_note` (`user_id`, `ticker`)
);

CREATE TABLE IF NOT EXISTS `user_page_note_revision` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` varchar(36) NOT NULL,
  `ticker` varchar(32) NOT NULL,
  `body` text NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_user_page_note_rev` (`user_id`, `ticker`)
);

CREATE TABLE IF NOT EXISTS `user_pattern_favorite` (
  `user_id` varchar(36) NOT NULL,
  `pattern_id` varchar(64) NOT NULL,
  UNIQUE KEY `uq_user_pattern_fav` (`user_id`, `pattern_id`)
);

CREATE TABLE IF NOT EXISTS `user_telegram` (
  `user_id` varchar(36) NOT NULL,
  `chat_id` varchar(32) NULL,
  `link_token` varchar(64) NOT NULL,
  `linked_at` datetime NULL,
  PRIMARY KEY (`user_id`)
);

CREATE TABLE IF NOT EXISTS `pattern_subscription` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` varchar(36) NOT NULL,
  `pattern` varchar(64) NOT NULL,
  `ticker` varchar(32) NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_pattern_sub_user` (`user_id`),
  UNIQUE KEY `uq_pattern_sub` (`user_id`, `pattern`, `ticker`)
);