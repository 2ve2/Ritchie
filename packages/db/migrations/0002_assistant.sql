CREATE TABLE "assistants" (
	"salon_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"services" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hours" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"map_url" text DEFAULT '' NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"handoff_hours" integer DEFAULT 24 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistants_handoff_hours_range" CHECK ("assistants"."handoff_hours" between 1 and 168)
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "paused_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "author" text;--> statement-breakpoint
ALTER TABLE "assistants" ADD CONSTRAINT "assistants_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_salon_author_sent" ON "messages" USING btree ("salon_id","author","sent_at");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_author_valid" CHECK ("messages"."author" in ('customer', 'assistant', 'salon'));