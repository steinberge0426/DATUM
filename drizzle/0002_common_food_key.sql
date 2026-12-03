ALTER TABLE `nutrition_entries` ADD `food_key` text;--> statement-breakpoint
CREATE INDEX `ne_user_food_key_idx` ON `nutrition_entries` (`user_id`,`food_key`);