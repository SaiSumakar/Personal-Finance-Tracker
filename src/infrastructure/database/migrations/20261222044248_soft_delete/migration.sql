ALTER TABLE `transactions` ADD `deleted_at` integer;--> statement-breakpoint
DROP INDEX IF EXISTS `transactions_repeating_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_repeating_idx` ON `transactions` (`repeating_id`,`repeating_due`) WHERE "transactions"."deleted_at" IS NULL;
