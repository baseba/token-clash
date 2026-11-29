ALTER TABLE `trainers` ADD `github_id` integer;--> statement-breakpoint
ALTER TABLE `trainers` ADD `github_login` text;--> statement-breakpoint
CREATE UNIQUE INDEX `trainers_github_id` ON `trainers` (`github_id`);