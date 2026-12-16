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

export type StoredMessage = Inbound & {
	author: (typeof messageAuthors)[number];
};

/** Stores a customer's message (spec 002, FR-7). False when already stored. */
export function saveInbound(
	db: Db,
	salonId: string,
	message: Inbound,
): Promise<boolean> {
	return saveMessage(db, salonId, { ...message, author: "customer" });
}

/**
 * Stores one message under its conversation. Returns false when the same
 * WhatsApp message was already stored.
 */
export async function saveMessage(
	db: Db,
	salonId: string,
	message: StoredMessage,
): Promise<boolean> {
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
		return inserted.length > 0;
	});
}
