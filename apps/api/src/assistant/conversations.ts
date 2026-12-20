import {
	assistants,
	conversations,
	type Db,
	handoffs,
	messages,
} from "@ritchie/db";
import {
	type ConversationDto,
	type ConversationSummaryDto,
	conversationState,
	defaultAssistantSettings,
	type MessageDto,
	startOfMonthInPlatformZone,
} from "@ritchie/shared";
import {
	and,
	count,
	desc,
	eq,
	gt,
	gte,
	inArray,
	isNotNull,
	sql,
} from "drizzle-orm";

const HOUR = 60 * 60 * 1000;
const LIST_LIMIT = 200;
const THREAD_LIMIT = 200;

type ConversationRow = typeof conversations.$inferSelect;

function toDto(row: ConversationRow, now: Date): ConversationDto {
	const state = conversationState(row, now);
	return {
		id: row.id,
		customerJid: row.customerJid,
		customerName: row.customerName,
		phone: row.customerJid.endsWith("@s.whatsapp.net")
			? (row.customerJid.split("@")[0] ?? null)
			: null,
		state,
		// A reason only means something while the conversation needs a reply.
		handoffReason: state === "needs_reply" ? row.handoffReason : null,
		lastMessageAt: row.lastMessageAt.toISOString(),
	};
}

const needsReply = (now: Date) =>
	and(
		isNotNull(conversations.needsReplySince),
		gt(conversations.pausedUntil, now),
	);

/**
 * The salon's conversations, newest activity first, with each one's latest
 * message, and how many need a reply (spec 004, FR-6, FR-9).
 */
export async function listConversations(
	db: Db,
	salonId: string,
	now: Date,
	{ needsReplyOnly = false }: { needsReplyOnly?: boolean } = {},
): Promise<{ conversations: ConversationSummaryDto[]; needsReply: number }> {
	const [rows, [counted]] = await Promise.all([
		db
			.select()
			.from(conversations)
			.where(
				and(
					eq(conversations.salonId, salonId),
					needsReplyOnly ? needsReply(now) : undefined,
				),
			)
			.orderBy(desc(conversations.lastMessageAt))
			.limit(LIST_LIMIT),
		db
			.select({ n: count() })
			.from(conversations)
			.where(and(eq(conversations.salonId, salonId), needsReply(now))),
	]);

	const ids = rows.map((r) => r.id);
	const latest =
		ids.length === 0
			? []
			: await db
					.selectDistinctOn([messages.conversationId], {
						conversationId: messages.conversationId,
						author: messages.author,
						kind: messages.kind,
						body: messages.body,
						sentAt: messages.sentAt,
					})
					.from(messages)
					.where(
						and(
							eq(messages.salonId, salonId),
							inArray(messages.conversationId, ids),
						),
					)
					.orderBy(
						messages.conversationId,
						desc(messages.sentAt),
						desc(messages.createdAt),
					);
	const byConversation = new Map(latest.map((m) => [m.conversationId, m]));

	return {
		conversations: rows.map((row) => {
			const last = byConversation.get(row.id);
			return {
				...toDto(row, now),
				lastMessage: last
					? {
							author: last.author,
							kind: last.kind,
							body: last.body,
							sentAt: last.sentAt.toISOString(),
						}
					: null,
			};
		}),
		needsReply: counted?.n ?? 0,
	};
}

/** One conversation and its latest messages, oldest first (FR-7). Null if not this salon's. */
export async function getConversation(
	db: Db,
	salonId: string,
	conversationId: string,
	now: Date,
): Promise<{ conversation: ConversationDto; messages: MessageDto[] } | null> {
	const [row] = await db
		.select()
		.from(conversations)
		.where(
			and(
				eq(conversations.id, conversationId),
				eq(conversations.salonId, salonId),
			),
		)
		.limit(1);
	if (!row) return null;
	const newest = await db
		.select({
			id: messages.id,
			author: messages.author,
			kind: messages.kind,
			body: messages.body,
			sentAt: messages.sentAt,
		})
		.from(messages)
		.where(eq(messages.conversationId, conversationId))
		.orderBy(desc(messages.sentAt), desc(messages.createdAt))
		.limit(THREAD_LIMIT);
	return {
		conversation: toDto(row, now),
		messages: newest
			.reverse()
			.map((m) => ({ ...m, sentAt: m.sentAt.toISOString() })),
	};
}

const ownConversation = (salonId: string, conversationId: string) =>
	and(eq(conversations.id, conversationId), eq(conversations.salonId, salonId));

/** The salon takes over: the assistant stays silent for the handoff hours (FR-5). */
export async function takeOver(
	db: Db,
	salonId: string,
	conversationId: string,
	now: Date,
	handoffHours: number,
): Promise<boolean> {
	const updated = await db
		.update(conversations)
		.set({
			pausedUntil: new Date(now.getTime() + handoffHours * HOUR),
			needsReplySince: null,
			handoffReason: null,
		})
		.where(ownConversation(salonId, conversationId))
		.returning({ id: conversations.id });
	return updated.length > 0;
}

/** Extends a conversation's pause to `until`, never shortens it. */
export function pauseAtLeast(until: Date) {
	return sql`greatest(coalesce(${conversations.pausedUntil}, ${until}), ${until})`;
}

/**
 * The salon cancelled this customer's booking: the conversation needs the
 * salon, and the assistant stays silent for the handoff hours, so it does
 * not book again on its own (spec 005, FR-10). Returns the conversation, if
 * the customer has one.
 */
export async function holdForSalon(
	db: Db,
	salonId: string,
	customerJid: string,
	now: Date,
): Promise<string | null> {
	const [assistant] = await db
		.select({ handoffHours: assistants.handoffHours })
		.from(assistants)
		.where(eq(assistants.salonId, salonId))
		.limit(1);
	const hours =
		assistant?.handoffHours ?? defaultAssistantSettings.handoffHours;
	const [held] = await db
		.update(conversations)
		.set({
			pausedUntil: pauseAtLeast(new Date(now.getTime() + hours * HOUR)),
			needsReplySince: now,
			handoffReason: "booking",
		})
		.where(
			and(
				eq(conversations.salonId, salonId),
				eq(conversations.customerJid, customerJid),
			),
		)
		.returning({ id: conversations.id });
	return held?.id ?? null;
}

/** The salon gives the conversation back: the assistant answers again (FR-4). */
export async function giveBack(
	db: Db,
	salonId: string,
	conversationId: string,
): Promise<boolean> {
	const updated = await db
		.update(conversations)
		.set({ pausedUntil: null, needsReplySince: null, handoffReason: null })
		.where(ownConversation(salonId, conversationId))
		.returning({ id: conversations.id });
	return updated.length > 0;
}

/** Handoffs this Riyadh month for every salon that had any (FR-10). */
export async function monthlyHandoffsBySalon(
	db: Db,
	now: Date,
): Promise<Map<string, number>> {
	const rows = await db
		.select({ salonId: handoffs.salonId, n: count() })
		.from(handoffs)
		.where(gte(handoffs.createdAt, startOfMonthInPlatformZone(now)))
		.groupBy(handoffs.salonId);
	return new Map(rows.map((r) => [r.salonId, r.n]));
}
