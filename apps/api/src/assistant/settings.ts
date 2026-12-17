import { assistants, type Db, messages } from "@ritchie/db";
import {
	type AssistantSettings,
	defaultAssistantSettings,
	startOfMonthInPlatformZone,
	type Usage,
} from "@ritchie/shared";
import { and, count, countDistinct, eq, gte } from "drizzle-orm";

/** The salon's assistant settings, or the defaults if it never saved any. */
export async function getAssistantSettings(
	db: Db,
	salonId: string,
): Promise<AssistantSettings> {
	const [row] = await db
		.select()
		.from(assistants)
		.where(eq(assistants.salonId, salonId))
		.limit(1);
	if (!row) return defaultAssistantSettings;
	return {
		enabled: row.enabled,
		services: row.services,
		hours: row.hours,
		address: row.address,
		mapUrl: row.mapUrl,
		instructions: row.instructions,
		handoffHours: row.handoffHours,
		booking: {
			enabled: row.bookingEnabled,
			capacity: row.bookingCapacity,
			daysAhead: row.bookingDaysAhead,
			noticeHours: row.bookingNoticeHours,
		},
	};
}

/** Replaces the salon's assistant settings (spec 003, FR-1, FR-2). */
export async function saveAssistantSettings(
	db: Db,
	salonId: string,
	settings: AssistantSettings,
): Promise<void> {
	const { booking, ...rest } = settings;
	const row = {
		...rest,
		bookingEnabled: booking.enabled,
		bookingCapacity: booking.capacity,
		bookingDaysAhead: booking.daysAhead,
		bookingNoticeHours: booking.noticeHours,
	};
	await db
		.insert(assistants)
		.values({ salonId, ...row })
		.onConflictDoUpdate({ target: assistants.salonId, set: row });
}

const assistantRepliesThisMonth = (now: Date) =>
	and(
		eq(messages.author, "assistant"),
		gte(messages.sentAt, startOfMonthInPlatformZone(now)),
	);

/**
 * This Riyadh month's usage: assistant replies, and customers who got at
 * least one (spec 003, FR-10, FR-11).
 */
export async function monthlyUsage(
	db: Db,
	salonId: string,
	now: Date,
): Promise<Usage> {
	const [row] = await db
		.select({
			messages: count(),
			conversations: countDistinct(messages.conversationId),
		})
		.from(messages)
		.where(and(eq(messages.salonId, salonId), assistantRepliesThisMonth(now)));
	return row ?? { messages: 0, conversations: 0 };
}

/** Usage for every salon that has any this month, in one query. */
export async function monthlyUsageBySalon(
	db: Db,
	now: Date,
): Promise<Map<string, Usage>> {
	const rows = await db
		.select({
			salonId: messages.salonId,
			messages: count(),
			conversations: countDistinct(messages.conversationId),
		})
		.from(messages)
		.where(assistantRepliesThisMonth(now))
		.groupBy(messages.salonId);
	return new Map(rows.map(({ salonId, ...usage }) => [salonId, usage]));
}

/** Whether the assistant already replied in this conversation this month. */
export async function answeredThisMonth(
	db: Db,
	conversationId: string,
	now: Date,
): Promise<boolean> {
	const [row] = await db
		.select({ id: messages.id })
		.from(messages)
		.where(
			and(
				eq(messages.conversationId, conversationId),
				assistantRepliesThisMonth(now),
			),
		)
		.limit(1);
	return row !== undefined;
}
