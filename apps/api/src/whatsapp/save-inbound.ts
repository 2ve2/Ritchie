import {
	conversations,
	type Db,
	type messageAuthors,
	messages,
	salons,
} from "@ritchie/db";
import { eq, sql } from "drizzle-orm";
import { isSalonActive } from "../auth/session.ts";
import type { Inbound } from "./inbound.ts";

/** Whether the salon exists and is active right now (spec 001, FR-9). */
export async function salonIsActive(
	db: Db,
	salonId: string,
	now: Date,
): Promise<boolean> {
	const [salon] = await db
		.select()
		.from(salons)
		.where(eq(salons.id, salonId))
		.limit(1);
	return salon ? isSalonActive(salon, now) : false;
}

export type StoredMessage = Omit<Inbound, "author"> & {
	author: (typeof messageAuthors)[number];
};

/**
 * Stores a message from a private chat (spec 002, FR-7). Returns its
 * conversation id, or null when it was already stored.
 */
export function saveInbound(
	db: Db,
	salonId: string,
	message: Inbound,
): Promise<string | null> {
	return saveMessage(db, salonId, message);
}

/**
 * Stores one message under its conversation. Returns the conversation id,
 * or null when the same WhatsApp message was already stored.
 */
export async function saveMessage(
	db: Db,
	salonId: string,
	message: StoredMessage,
): Promise<string | null> {
	return db.transaction(async (tx) => {
		const [conversation] = await tx
			.insert(conversations)
			.values({
				salonId,
				customerJid: message.customerJid,
				customerName: message.customerName,
				lastMessageAt: message.sentAt,
			})
			.onConflictDoUpdate({
				target: [conversations.salonId, conversations.customerJid],
				set: {
					lastMessageAt: sql`greatest(${conversations.lastMessageAt}, excluded.last_message_at)`,
					customerName: sql`coalesce(excluded.customer_name, ${conversations.customerName})`,
				},
			})
			.returning({ id: conversations.id });
		if (!conversation) throw new Error("conversation upsert returned nothing");

		const inserted = await tx
			.insert(messages)
			.values({
				conversationId: conversation.id,
				salonId,
				waMessageId: message.waMessageId,
				direction: message.author === "customer" ? "in" : "out",
				author: message.author,
				kind: message.kind,
				body: message.body,
				sentAt: message.sentAt,
			})
			.onConflictDoNothing()
			.returning({ id: messages.id });
		return inserted.length > 0 ? conversation.id : null;
	});
}
