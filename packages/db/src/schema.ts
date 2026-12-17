import {
	type AssistantSettings,
	bookingActors,
	bookingStatuses,
	defaultAssistantSettings,
	handoffReasons,
	messageAuthors,
	messageKinds,
	reminderStates,
	userRoles,
} from "@ritchie/shared";
import { relations, sql } from "drizzle-orm";
import {
	boolean,
	check,
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

// Column names are camelCase here and snake_case in the database
// (`casing: "snake_case"` in the client and drizzle.config.ts).

const instant = () => timestamp({ withTimezone: true });

export const salons = pgTable(
	"salons",
	{
		id: uuid().primaryKey().defaultRandom(),
		name: text().notNull(),
		suspended: boolean().notNull().default(false),
		subscriptionEndsAt: instant().notNull(),
		featureBooking: boolean().notNull().default(false),
		featureReminders: boolean().notNull().default(false),
		featureKnowledgeFiles: boolean().notNull().default(false),
		/** null = unlimited */
		monthlyMessageLimit: integer(),
		/** null = unlimited */
		monthlyConversationLimit: integer(),
		/** WhatsApp sending limits, set by the platform owner (spec 002, FR-8). */
		waMinDelayMs: integer().notNull().default(1000),
		waMaxDelayMs: integer().notNull().default(4000),
		waMaxPerMinute: integer().notNull().default(20),
		createdAt: instant().notNull().defaultNow(),
		updatedAt: instant()
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		check(
			"salons_limits_positive",
			sql`coalesce(${t.monthlyMessageLimit}, 0) >= 0 and coalesce(${t.monthlyConversationLimit}, 0) >= 0`,
		),
		check(
			"salons_wa_delay_range",
			sql`0 <= ${t.waMinDelayMs} and ${t.waMinDelayMs} <= ${t.waMaxDelayMs}`,
		),
		check("salons_wa_per_minute_positive", sql`${t.waMaxPerMinute} >= 1`),
	],
);

export const users = pgTable(
	"users",
	{
		id: uuid().primaryKey().defaultRandom(),
		/** Always lowercase. */
		username: text().notNull().unique(),
		passwordHash: text().notNull(),
		role: text({ enum: userRoles }).notNull(),
		salonId: uuid().references(() => salons.id, { onDelete: "cascade" }),
		createdAt: instant().notNull().defaultNow(),
	},
	(t) => [
		check("users_role_valid", sql`${t.role} in ('owner', 'salon')`),
		check(
			"users_salon_matches_role",
			sql`(${t.role} = 'owner') = (${t.salonId} is null)`,
		),
		// One platform owner, and one salon owner per salon.
		uniqueIndex("users_single_owner")
			.on(t.role)
			.where(sql`${t.role} = 'owner'`),
		uniqueIndex("users_one_per_salon").on(t.salonId),
	],
);

export const sessions = pgTable("sessions", {
	id: uuid().primaryKey().defaultRandom(),
	/** SHA-256 of the cookie token. The token itself is never stored. */
	tokenHash: text().notNull().unique(),
	userId: uuid()
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	expiresAt: instant().notNull(),
	createdAt: instant().notNull().defaultNow(),
});

export const messageDirections = ["in", "out"] as const;
export { messageAuthors, messageKinds };

/** One customer's thread with one salon (spec 002, FR-7). */
export const conversations = pgTable(
	"conversations",
	{
		id: uuid().primaryKey().defaultRandom(),
		salonId: uuid()
			.notNull()
			.references(() => salons.id, { onDelete: "cascade" }),
		/** WhatsApp id of the customer, e.g. 9665…@s.whatsapp.net */
		customerJid: text().notNull(),
		customerName: text(),
		lastMessageAt: instant().notNull(),
		/** The assistant stays silent here until then: the salon wrote from its phone (spec 003, FR-7). */
		pausedUntil: instant(),
		/** Set when the assistant hands off; cleared when the salon acts (spec 004, FR-3). */
		needsReplySince: instant(),
		handoffReason: text({ enum: handoffReasons }),
		createdAt: instant().notNull().defaultNow(),
	},
	(t) => [
		uniqueIndex("conversations_salon_customer").on(t.salonId, t.customerJid),
		check(
			"conversations_handoff_reason_valid",
			sql`${t.handoffReason} in ('unknown_answer', 'human_requested', 'booking', 'complaint')`,
		),
	],
);

export const messages = pgTable(
	"messages",
	{
		id: uuid().primaryKey().defaultRandom(),
		conversationId: uuid()
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		salonId: uuid()
			.notNull()
			.references(() => salons.id, { onDelete: "cascade" }),
		waMessageId: text().notNull(),
		direction: text({ enum: messageDirections }).notNull(),
		author: text({ enum: messageAuthors }).notNull(),
		kind: text({ enum: messageKinds }).notNull(),
		/** Text, or a caption for media. Media content itself is not stored. */
		body: text(),
		sentAt: instant().notNull(),
		createdAt: instant().notNull().defaultNow(),
	},
	(t) => [
		// The same WhatsApp message is stored once, even if delivered twice.
		uniqueIndex("messages_salon_wa_id").on(t.salonId, t.waMessageId),
		check("messages_direction_valid", sql`${t.direction} in ('in', 'out')`),
		check(
			"messages_author_valid",
			sql`${t.author} in ('customer', 'assistant', 'salon')`,
		),
		// Monthly usage counts the assistant's replies (spec 003, FR-10, FR-11).
		index("messages_salon_author_sent").on(t.salonId, t.author, t.sentAt),
		check(
			"messages_kind_valid",
			sql`${t.kind} in ('text', 'image', 'audio', 'video', 'document', 'sticker', 'other')`,
		),
	],
);

/** One row per handoff, for the monthly count (spec 004, FR-10). */
export const handoffs = pgTable(
	"handoffs",
	{
		id: uuid().primaryKey().defaultRandom(),
		salonId: uuid()
			.notNull()
			.references(() => salons.id, { onDelete: "cascade" }),
		conversationId: uuid()
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		reason: text({ enum: handoffReasons }).notNull(),
		createdAt: instant().notNull().defaultNow(),
	},
	(t) => [
		index("handoffs_salon_created").on(t.salonId, t.createdAt),
		check(
			"handoffs_reason_valid",
			sql`${t.reason} in ('unknown_answer', 'human_requested', 'booking', 'complaint')`,
		),
	],
);

type Hours = AssistantSettings["hours"];
type Services = AssistantSettings["services"];

/** What the salon owner tells the assistant (spec 003, FR-1, FR-2, FR-7). One row per salon. */
export const assistants = pgTable(
	"assistants",
	{
		salonId: uuid()
			.primaryKey()
			.references(() => salons.id, { onDelete: "cascade" }),
		enabled: boolean().notNull().default(false),
		services: jsonb().$type<Services>().notNull().default([]),
		hours: jsonb().$type<Hours>().notNull().default({}),
		address: text().notNull().default(""),
		mapUrl: text().notNull().default(""),
		instructions: text().notNull().default(""),
		handoffHours: integer()
			.notNull()
			.default(defaultAssistantSettings.handoffHours),
		/** Booking rules (spec 005, FR-1). */
		bookingEnabled: boolean()
			.notNull()
			.default(defaultAssistantSettings.booking.enabled),
		bookingCapacity: integer()
			.notNull()
			.default(defaultAssistantSettings.booking.capacity),
		bookingDaysAhead: integer()
			.notNull()
			.default(defaultAssistantSettings.booking.daysAhead),
		bookingNoticeHours: integer()
			.notNull()
			.default(defaultAssistantSettings.booking.noticeHours),
		/** One reminder before each booking (spec 006, FR-1). */
		remindersEnabled: boolean()
			.notNull()
			.default(defaultAssistantSettings.reminders.enabled),
		remindersHoursBefore: integer()
			.notNull()
			.default(defaultAssistantSettings.reminders.hoursBefore),
		updatedAt: instant()
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		check(
			"assistants_handoff_hours_range",
			sql`${t.handoffHours} between 1 and 168`,
		),
		check(
			"assistants_booking_ranges",
			sql`${t.bookingCapacity} between 1 and 50 and ${t.bookingDaysAhead} between 1 and 365 and ${t.bookingNoticeHours} between 0 and 72`,
		),
		check(
			"assistants_reminders_hours_range",
			sql`${t.remindersHoursBefore} between 1 and 72`,
		),
	],
);

export { bookingActors, bookingStatuses, reminderStates };

/**
 * One appointment (spec 005). The service is copied at booking time, so
 * editing the salon's services later leaves existing bookings as they were.
 */
export const bookings = pgTable(
	"bookings",
	{
		id: uuid().primaryKey().defaultRandom(),
		salonId: uuid()
			.notNull()
			.references(() => salons.id, { onDelete: "cascade" }),
		conversationId: uuid().references(() => conversations.id, {
			onDelete: "set null",
		}),
		customerJid: text().notNull(),
		customerName: text(),
		serviceName: text().notNull(),
		durationMinutes: integer().notNull(),
		priceSar: numeric({ precision: 10, scale: 2, mode: "number" }).notNull(),
		startsAt: instant().notNull(),
		endsAt: instant().notNull(),
		status: text({ enum: bookingStatuses }).notNull().default("confirmed"),
		cancelledBy: text({ enum: bookingActors }),
		/** The reminder for the current start time (spec 006); null until due. */
		reminder: text({ enum: reminderStates }),
		/** When the customer last moved it; a later reminder time is skipped (spec 006, FR-3). */
		movedAt: instant(),
		createdAt: instant().notNull().defaultNow(),
		updatedAt: instant()
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		index("bookings_salon_starts").on(t.salonId, t.startsAt),
		index("bookings_salon_customer_starts").on(
			t.salonId,
			t.customerJid,
			t.startsAt,
		),
		check("bookings_ends_after_start", sql`${t.endsAt} > ${t.startsAt}`),
		check(
			"bookings_status_valid",
			sql`${t.status} in ('confirmed', 'cancelled')`,
		),
		check(
			"bookings_cancelled_by",
			sql`(${t.status} = 'cancelled') = (${t.cancelledBy} is not null) and coalesce(${t.cancelledBy} in ('customer', 'salon'), true)`,
		),
		check(
			"bookings_reminder_valid",
			sql`coalesce(${t.reminder} in ('sent', 'failed'), true)`,
		),
	],
);

export const salonsRelations = relations(salons, ({ one, many }) => ({
	owner: one(users, { fields: [salons.id], references: [users.salonId] }),
	conversations: many(conversations),
}));

export const conversationsRelations = relations(
	conversations,
	({ one, many }) => ({
		salon: one(salons, {
			fields: [conversations.salonId],
			references: [salons.id],
		}),
		messages: many(messages),
	}),
);

export const messagesRelations = relations(messages, ({ one }) => ({
	conversation: one(conversations, {
		fields: [messages.conversationId],
		references: [conversations.id],
	}),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
	salon: one(salons, { fields: [users.salonId], references: [salons.id] }),
	sessions: many(sessions),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
	user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export type Salon = typeof salons.$inferSelect;
export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Assistant = typeof assistants.$inferSelect;
export type BookingRow = typeof bookings.$inferSelect;
