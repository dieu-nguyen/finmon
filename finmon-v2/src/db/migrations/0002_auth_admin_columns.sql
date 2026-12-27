-- Columns the Better Auth admin plugin reads on every session lookup

ALTER TABLE `user` ADD COLUMN `banned` tinyint(1) NULL DEFAULT 0;
ALTER TABLE `user` ADD COLUMN `banReason` text NULL;
ALTER TABLE `user` ADD COLUMN `banExpires` datetime NULL;
ALTER TABLE `session` ADD COLUMN `impersonatedBy` varchar(36) NULL;
