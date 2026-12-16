import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, conversations, messages } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import { seedSalon } from "../testing.ts";
import type { Inbound } from "./inbound.ts";
import { salonIsActive, saveInbound } from "./save-inbound.ts";

const db = await openTestDb();

const hello: Inbound = {
	waMessageId: "MSG1",
	customerJid: "966500000001@s.whatsapp.net",
	customerName: "نورة",
	kind: "text",
	body: "السلام عليكم",
	sentAt: new Date("2027-01-01T10:00:00Z"),
	author: "customer",
};

describe.skipIf(!db)("saveInbound", () => {
	if (!db) return;
	beforeEach(() => resetTestDb(db));
	afterAll(() => closeDb(db));

	test("stores a message once, even when delivered twice (AC-3)", async () => {
		const { salon } = await seedSalon(db);
		expect(await saveInbound(db, salon.id, hello)).toBeString();
		expect(await saveInbound(db, salon.id, hello)).toBeNull();

		const stored = await db.select().from(messages);
		expect(stored).toHaveLength(1);
		expect(stored[0]).toMatchObject({
			salonId: salon.id,
			direction: "in",
			author: "customer",
			kind: "text",
			body: "السلام عليكم",
		});
	});

	test("one conversation per customer; newest time and latest name win", async () => {
		const { salon } = await seedSalon(db);
		await saveInbound(db, salon.id, hello);
		await saveInbound(db, salon.id, {
			...hello,
			waMessageId: "MSG0",
			customerName: null,
			sentAt: new Date("2027-01-01T09:00:00Z"),
		});
		await saveInbound(db, salon.id, {
			...hello,
			waMessageId: "MSG2",
			customerName: "نورة أحمد",
			sentAt: new Date("2027-01-01T11:00:00Z"),
		});

		const [conversation, ...rest] = await db.select().from(conversations);
		expect(rest).toEqual([]);
		expect(conversation?.customerName).toBe("نورة أحمد");
		expect(conversation?.lastMessageAt.toISOString()).toBe(
			"2027-01-01T11:00:00.000Z",
		);
		expect(await db.select().from(messages)).toHaveLength(3);
	});

	test("salons keep separate conversations with the same customer", async () => {
		const a = await seedSalon(db, { username: "a" });
		const b = await seedSalon(db, { username: "b" });
		await saveInbound(db, a.salon.id, hello);
		await saveInbound(db, b.salon.id, hello);
		expect(await db.select().from(conversations)).toHaveLength(2);
		expect(await db.select().from(messages)).toHaveLength(2);
	});

	test("salonIsActive reflects suspension and expiry", async () => {
		const active = await seedSalon(db, { username: "a" });
		const suspended = await seedSalon(db, { username: "b", suspended: true });
		const expired = await seedSalon(db, {
			username: "c",
			subscriptionEndsAt: new Date(Date.now() - 1000),
		});
		const now = new Date();
		expect(await salonIsActive(db, active.salon.id, now)).toBe(true);
		expect(await salonIsActive(db, suspended.salon.id, now)).toBe(false);
		expect(await salonIsActive(db, expired.salon.id, now)).toBe(false);
	});
});
