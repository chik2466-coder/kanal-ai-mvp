ALTER TABLE `projects` ADD `profile_binding_updated_at` text;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `data_status` text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `period_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `metric_states_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `realtime_48h_total` integer;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `monetization_status` text;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `income_minor_units` integer;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `income_currency` text;--> statement-breakpoint
ALTER TABLE `channel_stats_snapshots` ADD `audience_status` text;--> statement-breakpoint
CREATE TABLE `channel_private_import_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`operation` text NOT NULL,
	`idempotency_key_hash` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`resource_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `channel_private_receipts_project_operation_key_uidx` ON `channel_private_import_receipts` (`project_id`,`operation`,`idempotency_key_hash`);--> statement-breakpoint
CREATE INDEX `channel_private_receipts_created_idx` ON `channel_private_import_receipts` (`created_at`);
