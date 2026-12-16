import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb } from "./client.ts";
import { conversations, messages, salons } from "./schema.ts";
import { openTestDb, resetTestDb } from "./testing.ts";

const db = await openTestDb();

describe.skipIf(!db)("WhatsApp tables", () => {
	if (!db) return;
	beforeEach(() => resetTestDb(db));
	afterAll(() => closeDb(db));

	const seed = async () => {
		const [salon] = await db
			.insert(salons)
			.values({ name: "s", subscriptionEndsAt: new Date(Date.now() + 1e9) })
			.returning();
		if (!salon) throw new Error("no salon");
		const [conversation] = await db
			.insert(conversations)
			.values({
				salonId: salon.id,
				customerJid: "966500000000@s.whatsapp.net",
				lastMessageAt: new Date(),
			})
			.returning();
		if (!conversation) throw new Error("no conversation");
		return { salon, conversation };
	};

	test("new salons get the default sending limits", async () => {
		const { salon } = await seed();
		expect([
			salon.waMinDelayMs,
			salon.waMaxDelayMs,
			salon.waMaxPerMinute,
		]).toEqual([1000, 4000, 20]);
	});

	test("a WhatsApp message id is stored once per salon", async () => {
		const { salon, conversation } = await seed();
		const row = {
			conversationId: conversation.id,
			salonId: salon.id,
			waMessageId: "ABC123",
			direction: "in" as const,
			author: "customer" as const,
			kind: "text" as const,
			body: "مرحبا",
			sentAt: new Date(),
		};
		await db.insert(messages).values(row);
		const again = await db
			.insert(messages)
			.values(row)
			.onConflictDoNothing()
			.returning();
		expect(again).toEqual([]);
	});

	test("a delay range with min above max is rejected", async () => {
		const insertBad = async () =>
			db.insert(salons).values({
				name: "bad",
				subscriptionEndsAt: new Date(),
				waMinDelayMs: 5000,
				waMaxDelayMs: 1000,
			});
		await expect(insertBad()).rejects.toThrow();
	});
});
