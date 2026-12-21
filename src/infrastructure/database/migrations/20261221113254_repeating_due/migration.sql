ALTER TABLE `transactions` ADD `repeating_due` text;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_repeating_idx` ON `transactions` (`repeating_id`,`repeating_due`);