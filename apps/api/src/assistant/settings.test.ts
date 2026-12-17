import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import { defaultAssistantSettings } from "@ritchie/shared";
import { seedSalon } from "../testing.ts";
import { saveMessage } from "../whatsapp/save-inbound.ts";
import {
	getAssistantSettings,
	monthlyUsage,
	monthlyUsageBySalon,
	saveAssistantSettings,
} from "./settings.ts";

const db = await openTestDb();

describe.skipIf(!db)("assistant settings and usage", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	test("a salon starts with the defaults, then keeps what it saves", async () => {
		const { salon } = await seedSalon(db);
		expect(await getAssistantSettings(db, salon.id)).toEqual(
			defaultAssistantSettings,
		);

		const settings = {
			...defaultAssistantSettings,
			enabled: true,
			services: [
				{
					name: "صبغة",
					priceSar: 250,
					durationMinutes: 90,
					maxAtOnce: null,
					note: "",
				},
			],
			hours: { sun: { open: "10:00", close: "22:00" }, fri: null },
			instructions: "نستقبل النساء فقط.",
		};
		await saveAssistantSettings(db, salon.id, settings);
		expect(await getAssistantSettings(db, salon.id)).toEqual(settings);

		await saveAssistantSettings(db, salon.id, { ...settings, enabled: false });
		expect((await getAssistantSettings(db, salon.id)).enabled).toBe(false);
	});

	test("usage counts this Riyadh month's assistant replies and the customers who got them", async () => {
		const { salon } = await seedSalon(db);
		const other = await seedSalon(db, { username: "other" });
		// 2027-03-01 00:30 in Riyadh.
		const now = new Date("2027-02-28T21:30:00Z");
		let n = 0;
		const message = async (
			salonId: string,
			customer: string,
			author: "customer" | "assistant" | "salon",
			sentAt: Date,
		) =>
			saveMessage(db, salonId, {
				waMessageId: `M${n++}`,
				customerJid: `${customer}@s.whatsapp.net`,
				customerName: null,
				kind: "text",
				body: "x",
				sentAt,
				author,
			});

		const thisMonth = new Date("2027-02-28T21:10:00Z");
		const lastMonth = new Date("2027-02-28T20:50:00Z");
		await message(salon.id, "966500000001", "assistant", thisMonth);
		await message(salon.id, "966500000001", "assistant", thisMonth);
		await message(salon.id, "966500000002", "assistant", thisMonth);
		await message(salon.id, "966500000003", "customer", thisMonth);
		await message(salon.id, "966500000004", "salon", thisMonth);
		await message(salon.id, "966500000005", "assistant", lastMonth);
		await message(other.salon.id, "966500000001", "assistant", thisMonth);

		expect(await monthlyUsage(db, salon.id, now)).toEqual({
			messages: 3,
			conversations: 2,
		});
		const all = await monthlyUsageBySalon(db, now);
		expect(all.get(salon.id)).toEqual({ messages: 3, conversations: 2 });
		expect(all.get(other.salon.id)).toEqual({ messages: 1, conversations: 1 });
	});
});
