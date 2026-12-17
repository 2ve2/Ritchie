CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"conversation_id" uuid,
	"customer_jid" text NOT NULL,
	"customer_name" text,
	"service_name" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"price_sar" numeric(10, 2) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"cancelled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_ends_after_start" CHECK ("bookings"."ends_at" > "bookings"."starts_at"),
	CONSTRAINT "bookings_status_valid" CHECK ("bookings"."status" in ('confirmed', 'cancelled')),
	CONSTRAINT "bookings_cancelled_by" CHECK (("bookings"."status" = 'cancelled') = ("bookings"."cancelled_by" is not null) and coalesce("bookings"."cancelled_by" in ('customer', 'salon'), true))
);
--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "booking_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "booking_capacity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "booking_days_ahead" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "booking_notice_hours" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_salon_starts" ON "bookings" USING btree ("salon_id","starts_at");--> statement-breakpoint
CREATE INDEX "bookings_salon_customer_starts" ON "bookings" USING btree ("salon_id","customer_jid","starts_at");--> statement-breakpoint
ALTER TABLE "assistants" ADD CONSTRAINT "assistants_booking_ranges" CHECK ("assistants"."booking_capacity" between 1 and 50 and "assistants"."booking_days_ahead" between 1 and 365 and "assistants"."booking_notice_hours" between 0 and 72);