ALTER TABLE "assistants" ADD COLUMN "reminders_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "reminders_hours_before" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "reminder" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "moved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assistants" ADD CONSTRAINT "assistants_reminders_hours_range" CHECK ("assistants"."reminders_hours_before" between 1 and 72);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_reminder_valid" CHECK (coalesce("bookings"."reminder" in ('sent', 'failed'), true));