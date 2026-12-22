CREATE TABLE `repeating_payments` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`amount` integer NOT NULL,
	`account_id` text NOT NULL,
	`to_account_id` text,
	`category_id` text,
	`unit` text NOT NULL,
	`every` integer NOT NULL,
	`start` text NOT NULL,
	`next_due` text NOT NULL,
	`paused_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	CONSTRAINT `fk_repeating_payments_account_id_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE RESTRICT,
	CONSTRAINT `fk_repeating_payments_to_account_id_accounts_id_fk` FOREIGN KEY (`to_account_id`) REFERENCES `accounts`(`id`) ON DELETE RESTRICT,
	CONSTRAINT `fk_repeating_payments_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT,
	CONSTRAINT "repeating_amount_check" CHECK(typeof("amount") = 'integer' AND "amount" > 0),
	CONSTRAINT "repeating_every_check" CHECK(typeof("every") = 'integer' AND "every" BETWEEN 1 AND 365),
	CONSTRAINT "repeating_unit_check" CHECK("unit" IN ('day', 'week', 'month', 'year')),
	CONSTRAINT "repeating_start_check" CHECK("start" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "repeating_next_due_check" CHECK("next_due" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "repeating_shape_check" CHECK(("type" = 'transfer' AND "to_account_id" IS NOT NULL AND "to_account_id" <> "account_id" AND "category_id" IS NULL)
        OR ("type" IN ('expense', 'income') AND "to_account_id" IS NULL AND "category_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `repeating_id` text REFERENCES repeating_payments(id) ON DELETE SET NULL;