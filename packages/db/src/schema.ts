import { userRoles } from "@ritchie/shared";
import { relations, sql } from "drizzle-orm";
import {
	boolean,
	check,
	integer,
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

export const salonsRelations = relations(salons, ({ one }) => ({
	owner: one(users, { fields: [salons.id], references: [users.salonId] }),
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
