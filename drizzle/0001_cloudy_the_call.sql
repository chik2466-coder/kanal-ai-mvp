ALTER TABLE `calendar_items` ADD `risk_flags_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_brands` ADD `avatar_prompt` text DEFAULT '' NOT NULL;