CREATE TABLE `channel_stats_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`sync_run_id` text,
	`provider` text NOT NULL,
	`completeness` text NOT NULL,
	`subscriber_count` integer,
	`views` integer,
	`publication_count` integer,
	`engagement_rate_basis_points` integer,
	`captured_at` text NOT NULL,
	`source_updated_at` text,
	`provenance_json` text DEFAULT '{}' NOT NULL,
	`raw_json` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sync_run_id`) REFERENCES `channel_sync_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channel_stats_project_provider_captured_uidx` ON `channel_stats_snapshots` (`project_id`,`provider`,`captured_at`);--> statement-breakpoint
CREATE INDEX `channel_stats_project_captured_idx` ON `channel_stats_snapshots` (`project_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `channel_sync_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`provider` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`error_code` text,
	`message` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `channel_sync_runs_project_started_idx` ON `channel_sync_runs` (`project_id`,`started_at`);--> statement-breakpoint
ALTER TABLE `projects` ADD `channel_origin` text DEFAULT 'generated' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `dzen_channel_id` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `avatar_url` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `stats_provider` text DEFAULT 'public_dzen' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `sync_status` text DEFAULT 'not_configured' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `sync_message` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `last_sync_started_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `last_sync_finished_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `last_sync_success_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `next_sync_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `last_sync_error` text;--> statement-breakpoint
CREATE UNIQUE INDEX `projects_channel_url_uidx` ON `projects` (`channel_url`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_dzen_channel_id_uidx` ON `projects` (`dzen_channel_id`);