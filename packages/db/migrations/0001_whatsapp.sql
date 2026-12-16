CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"customer_jid" text NOT NULL,
	"customer_name" text,
	"last_message_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"salon_id" uuid NOT NULL,
	"wa_message_id" text NOT NULL,
	"direction" text NOT NULL,
	"kind" text NOT NULL,
	"body" text,
	"sent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_direction_valid" CHECK ("messages"."direction" in ('in', 'out')),
	CONSTRAINT "messages_kind_valid" CHECK ("messages"."kind" in ('text', 'image', 'audio', 'video', 'document', 'sticker', 'other'))
);
--> statement-breakpoint
ALTER TABLE "salons" ADD COLUMN "wa_min_delay_ms" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "salons" ADD COLUMN "wa_max_delay_ms" integer DEFAULT 4000 NOT NULL;--> statement-breakpoint
ALTER TABLE "salons" ADD COLUMN "wa_max_per_minute" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_salon_customer" ON "conversations" USING btree ("salon_id","customer_jid");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_salon_wa_id" ON "messages" USING btree ("salon_id","wa_message_id");--> statement-breakpoint
ALTER TABLE "salons" ADD CONSTRAINT "salons_wa_delay_range" CHECK (0 <= "salons"."wa_min_delay_ms" and "salons"."wa_min_delay_ms" <= "salons"."wa_max_delay_ms");--> statement-breakpoint
ALTER TABLE "salons" ADD CONSTRAINT "salons_wa_per_minute_positive" CHECK ("salons"."wa_max_per_minute" >= 1);