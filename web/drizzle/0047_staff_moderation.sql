ALTER TABLE `user` ADD `suspended_at` timestamp(3);--> statement-breakpoint
ALTER TABLE `reports` ADD `resolved_by` varchar(36);--> statement-breakpoint
ALTER TABLE `reports` ADD `note` text;--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `reports_resolved_by_user_id_fk` FOREIGN KEY (`resolved_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;