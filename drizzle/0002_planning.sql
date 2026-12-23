CREATE TABLE `weekly_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`quantity` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_targets_title_unique` ON `weekly_targets` (`title`);--> statement-breakpoint
ALTER TABLE `task_definitions` ADD `planned_date` text;--> statement-breakpoint
ALTER TABLE `task_definitions` ADD `weekly_target_id` text REFERENCES weekly_targets(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `user_preferences` ADD `theme` text DEFAULT 'auto' NOT NULL;
