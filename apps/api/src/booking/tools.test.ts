import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	defaultAssistantSettings,
	platformInstant,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { saveAssistantSettings } from "../assistant/settings.ts";
import { seedSalon } from "../testing.ts";
import { LocalCalendar } from "./local-calendar.ts";
import type { Customer } from "./provider.ts";
import { bookingTools } from "./tools.ts";

const db = await openTestDb();

// "Now" is Saturday 2026-12-19, 09:00 in Riyadh.
const now = platformInstant("2026-12-19", "09:00");

const settings: AssistantSettings = {
	...defaultAssistantSettings,
	enabled: true,
	services: [
		{
			name: "قص",
			priceSar: 80,
			durationMinutes: 60,
			maxAtOnce: null,
			note: "",
		},
		{
			name: "استشارة",
			priceSar: 0,
			durationMinutes: null,
			maxAtOnce: null,
			note: "",
		},
	],
	// Sunday has one hour; Monday is closed; Tuesday runs past midnight.
	hours: {
		sun: { open: "16:00", close: "17:00" },
		mon: null,
		tue: { open: "23:00", close: "01:00" },
	},
	booking: { enabled: true, capacity: 1, daysAhead: 30, noticeHours: 2 },
};

const ana = {
	jid: "966500000001@s.whatsapp.net",
	name: "أنا",
	conversationId: null,
};
const other = {
	jid: "966500000002@s.whatsapp.net",
	name: null,
	conversationId: null,
};

describe.skipIf(!db)("bookingTools", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	const setup = async () => {
		const { salon } = await seedSalon(db);
		await db
			.update(salons)
			.set({ featureBooking: true })
			.where(eq(salons.id, salon.id));
		await saveAssistantSettings(db, salon.id, settings);
		const provider = new LocalCalendar(db, { now: () => now });
		const toolsFor = async (customer: Customer) =>
			bookingTools({
				provider,
				salonId: salon.id,
				customer,
				upcoming: await provider.upcoming(salon.id, customer.jid),
			});
		return { provider, salonId: salon.id, toolsFor };
	};

	test("finds free times, and the nearest day when the asked one is full", async () => {
		const { toolsFor } = await setup();
		const tools = await toolsFor(ana);
		expect(
			await tools.call("find_free_times", {
				service: "قص",
				date: "2026-12-20",
			}),
		).toEqual({ date: "2026-12-20", weekday: "Sunday", times: ["16:00"] });
		// Monday is closed; Tuesday's last start is after midnight.
		expect(
			await tools.call("find_free_times", {
				service: "قص",
				date: "2026-12-21",
			}),
		).toEqual({
			date: "2026-12-21",
			weekday: "Monday",
			times: [],
			nearest: {
				date: "2026-12-22",
				weekday: "Tuesday",
				times: ["23:00", "23:15", "23:30", "23:45", "2026-12-23 00:00"],
			},
		});
	});

	test("books, then the time is taken and other times are offered", async () => {
		const { toolsFor } = await setup();
		const mine = await toolsFor(ana);
		expect(
			await mine.call("book", {
				service: "قص",
				date: "2026-12-22",
				time: "23:00",
			}),
		).toEqual({
			booked: {
				ref: "b1",
				service: "قص",
				weekday: "Tuesday",
				date: "2026-12-22",
				start: "23:00",
				end: "00:00",
				price_sar: 80,
			},
		});
		const theirs = await toolsFor(other);
		expect(
			await theirs.call("book", {
				service: "قص",
				date: "2026-12-22",
				time: "23:00",
			}),
		).toMatchObject({ error: "taken", other_times: ["2026-12-23 00:00"] });
		expect(
			await theirs.call("book", {
				service: "قص",
				date: "2026-12-23",
				time: "00:00",
			}),
		).toMatchObject({ booked: { date: "2026-12-23", start: "00:00" } });
	});

	test("moves and cancels by ref, only the customer's own bookings (FR-6, NFR-3)", async () => {
		const { provider, salonId, toolsFor } = await setup();
		await (await toolsFor(other)).call("book", {
			service: "قص",
			date: "2026-12-20",
			time: "16:00",
		});
		await (await toolsFor(ana)).call("book", {
			service: "قص",
			date: "2026-12-22",
			time: "23:00",
		});

		// A new reply: Ana's only booking is b1; the other customer's is unreachable.
		const tools = await toolsFor(ana);
		expect(await tools.call("cancel", { booking: "b2" })).toMatchObject({
			error: "not_found",
		});
		expect(
			await tools.call("move", {
				booking: "b1",
				date: "2026-12-23",
				time: "00:00",
			}),
		).toMatchObject({
			moved: { ref: "b1", date: "2026-12-23", start: "00:00" },
		});
		expect(await tools.call("cancel", { booking: "b1" })).toMatchObject({
			cancelled: { ref: "b1", service: "قص" },
		});
		expect(await provider.upcoming(salonId, ana.jid)).toEqual([]);
		expect(await provider.upcoming(salonId, other.jid)).toHaveLength(1);
	});

	test("errors carry a hint, and bad input is refused", async () => {
		const { toolsFor } = await setup();
		const tools = await toolsFor(ana);
		expect(
			await tools.call("find_free_times", {
				service: "استشارة",
				date: "2026-12-20",
			}),
		).toEqual({
			error: "not_bookable",
			hint: "This service cannot be booked here. Hand off with reason booking.",
		});
		expect(
			await tools.call("find_free_times", { service: "قص", date: "الأحد" }),
		).toMatchObject({ error: "bad_date" });
		expect(
			await tools.call("book", {
				service: "قص",
				date: "2026-12-20",
				time: "4pm",
			}),
		).toMatchObject({ error: "bad_time" });
		expect(
			await tools.call("book", {
				service: "قص",
				date: "2026-12-20",
				time: "16:30",
			}),
		).toMatchObject({ error: "unavailable" });
		expect(await tools.call("refund", {})).toEqual({
			error: "unknown_function",
		});
	});
});
