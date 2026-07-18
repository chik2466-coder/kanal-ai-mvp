CREATE TABLE `article_topics` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot_id` text NOT NULL,
	`article_id` text NOT NULL,
	`cluster_id` text NOT NULL,
	`confidence_permille` integer NOT NULL,
	`method` text NOT NULL,
	`matched_terms_json` text NOT NULL,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cluster_id`) REFERENCES `topic_clusters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_topics_article_cluster_uidx` ON `article_topics` (`article_id`,`cluster_id`);--> statement-breakpoint
CREATE INDEX `article_topics_snapshot_cluster_idx` ON `article_topics` (`snapshot_id`,`cluster_id`);--> statement-breakpoint
CREATE TABLE `articles` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`external_id` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`views` integer NOT NULL,
	`published_at` text,
	`source_label` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `articles_snapshot_url_uidx` ON `articles` (`snapshot_id`,`url`);--> statement-breakpoint
CREATE INDEX `articles_snapshot_views_idx` ON `articles` (`snapshot_id`,`views`);--> statement-breakpoint
CREATE INDEX `articles_snapshot_channel_idx` ON `articles` (`snapshot_id`,`channel_id`);--> statement-breakpoint
CREATE TABLE `calendar_items` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`snapshot_id` text,
	`title` text NOT NULL,
	`formula` text,
	`advice` text,
	`status` text NOT NULL,
	`scheduled_at` text,
	`source_order` integer,
	`fact_check_status` text DEFAULT 'required' NOT NULL,
	`source_label` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `calendar_items_project_schedule_idx` ON `calendar_items` (`project_id`,`scheduled_at`);--> statement-breakpoint
CREATE TABLE `channel_brands` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`selected_avatar_key` text NOT NULL,
	`avatar_options_json` text NOT NULL,
	`source_label` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channel_brands_project_uidx` ON `channel_brands` (`project_id`);--> statement-breakpoint
CREATE TABLE `channel_refresh_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`checked_at` text NOT NULL,
	`status` text NOT NULL,
	`http_status` integer,
	`final_url` text,
	`page_title` text,
	`canonical_url` text,
	`subscriber_count` integer,
	`content_hash` text,
	`etag` text,
	`last_modified` text,
	`error` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `channel_refresh_checks_snapshot_idx` ON `channel_refresh_checks` (`snapshot_id`);--> statement-breakpoint
CREATE TABLE `channels` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`catalog_rank` integer,
	`subscriber_count` integer,
	`views_30d` integer,
	`source_label` text NOT NULL,
	`source_updated_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channels_project_slug_uidx` ON `channels` (`project_id`,`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `channels_project_url_uidx` ON `channels` (`project_id`,`url`);--> statement-breakpoint
CREATE INDEX `channels_catalog_rank_idx` ON `channels` (`project_id`,`catalog_rank`);--> statement-breakpoint
CREATE TABLE `competitor_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`version` integer NOT NULL,
	`source_label` text NOT NULL,
	`fetched_at` text NOT NULL,
	`next_refresh_at` text NOT NULL,
	`status` text NOT NULL,
	`is_successful` integer DEFAULT false NOT NULL,
	`article_count` integer DEFAULT 0 NOT NULL,
	`qualified_count` integer DEFAULT 0 NOT NULL,
	`analyzed_channel_count` integer DEFAULT 0 NOT NULL,
	`base_snapshot_id` text,
	`last_error` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `competitor_snapshots_project_version_uidx` ON `competitor_snapshots` (`project_id`,`version`);--> statement-breakpoint
CREATE INDEX `competitor_snapshots_project_fetched_idx` ON `competitor_snapshots` (`project_id`,`fetched_at`);--> statement-breakpoint
CREATE TABLE `cost_events` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`action` text NOT NULL,
	`role` text NOT NULL,
	`provider` text,
	`model` text,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`cost_microunits` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'RUB' NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `cost_events_project_created_idx` ON `cost_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `feedback_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`text` text NOT NULL,
	`interpreted_title` text NOT NULL,
	`interpreted_detail` text NOT NULL,
	`scope` text NOT NULL,
	`affected_areas_json` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`confirmed_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `feedback_proposals_project_status_idx` ON `feedback_proposals` (`project_id`,`status`);--> statement-breakpoint
CREATE TABLE `project_artifacts` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`snapshot_id` text,
	`kind` text NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`content_text` text,
	`checksum` text,
	`source_label` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_artifacts_snapshot_kind_uidx` ON `project_artifacts` (`snapshot_id`,`kind`);--> statement-breakpoint
CREATE INDEX `project_artifacts_project_kind_idx` ON `project_artifacts` (`project_id`,`kind`);--> statement-breakpoint
CREATE TABLE `project_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`title` text NOT NULL,
	`detail` text NOT NULL,
	`scope` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_rules_project_updated_idx` ON `project_rules` (`project_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`niche` text NOT NULL,
	`platform` text DEFAULT 'dzen' NOT NULL,
	`status` text NOT NULL,
	`filter_min_views` integer DEFAULT 1000 NOT NULL,
	`analysis_weighting` text DEFAULT 'raw' NOT NULL,
	`source_label` text NOT NULL,
	`proteus_profile_id` text,
	`expected_account` text,
	`channel_url` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_slug_uidx` ON `projects` (`slug`);--> statement-breakpoint
CREATE TABLE `snapshot_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`article_count` integer NOT NULL,
	`average_views` integer NOT NULL,
	`median_views` integer NOT NULL,
	`qualified_count` integer NOT NULL,
	`max_views` integer NOT NULL,
	`subscriber_count` integer,
	`views_30d` integer,
	`fetched_at` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snapshot_channels_snapshot_channel_uidx` ON `snapshot_channels` (`snapshot_id`,`channel_id`);--> statement-breakpoint
CREATE INDEX `snapshot_channels_snapshot_idx` ON `snapshot_channels` (`snapshot_id`);--> statement-breakpoint
CREATE TABLE `topic_clusters` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`article_count` integer NOT NULL,
	`qualified_count` integer NOT NULL,
	`total_views` integer NOT NULL,
	`average_views` integer NOT NULL,
	`max_views` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`keywords_json` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topic_clusters_snapshot_key_uidx` ON `topic_clusters` (`snapshot_id`,`key`);--> statement-breakpoint
CREATE INDEX `topic_clusters_snapshot_order_idx` ON `topic_clusters` (`snapshot_id`,`sort_order`);