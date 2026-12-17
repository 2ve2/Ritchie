import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	defaultAssistantSettings,
	platformInstant,
	type SalonEvent,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { saveAssistantSettings } from "../assistant/settings.ts";
import { SalonEvents } from "../events.ts";
import { seedSalon } from "../testing.ts";
import { LocalCalendar } from "./local-calendar.ts";

const db = await openTestDb();

// 2026-12-20 is a Sunday. "Now" is Saturday 09:00 in Riyadh.
const SUN = "2026-12-20";
const now = platformInstant("2026-12-19", "09:00");
const at = (time: string) => platformInstant(SUN, time);

const settings: AssistantSettings = {
	...defaultAssistantSettings,
	enabled: true,
	services: [
		{
			name: "قص",
			priceSar: 80,
			durationMinutes: 45,
			maxAtOnce: null,
			note: "",
		},
		{
			name: "ليزر",
			priceSar: 300,
			durationMinutes: 30,
			maxAtOnce: 1,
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
	hours: { sun: { open: "16:00", close: "18:00" } },
	booking: { enabled: true, capacity: 1, daysAhead: 30, noticeHours: 2 },
};

const customer = (n: number) => ({
	jid: `96650000000${n}@s.whatsapp.net`,
	name: `عميلة ${n}`,
	conversationId: null,
});

describe.skipIf(!db)("LocalCalendar", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	const setup = async (
		change: Partial<AssistantSettings> = {},
		{ permitted = true, salon = "salon" } = {},
	) => {
		const { salon: row } = await seedSalon(db, { username: salon });
		await db
			.update(salons)
			.set({ featureBooking: permitted })
			.where(eq(salons.id, row.id));
		await saveAssistantSettings(db, row.id, { ...settings, ...change });
		const events = new SalonEvents();
		const heard: SalonEvent[] = [];
		events.subscribe(row.id, (e) => heard.push(e));
		const calendar = new LocalCalendar(db, { events, now: () => now });
		return { salonId: row.id, calendar, heard };
	};

	test("books a free time, which then stops being free", async () => {
		const { salonId, calendar, heard } = await setup();
		const booked = await calendar.book(
			salonId,
			customer(1),
			" قص ",
			at("16:00"),
		);
		expect(booked.ok).toBe(true);
		if (!booked.ok) return;
		expect(booked.value).toMatchObject({
			serviceName: "قص",
			durationMinutes: 45,
			priceSar: 80,
			status: "confirmed",
			customerName: "عميلة 1",
		});
		expect(booked.value.endsAt).toEqual(at("16:45"));
		expect(heard).toEqual([
			{
				type: "booking",
				bookingId: booked.value.id,
				action: "booked",
				by: "customer",
				customer: "عميلة 1",
				serviceName: "قص",
				startsAt: at("16:00").toISOString(),
			},
		]);

		const free = await calendar.freeTimes(salonId, "قص", SUN);
		expect(free.ok && free.value.map((d) => d.getTime())).not.toContain(
			at("16:00").getTime(),
		);
		expect(
			await calendar.book(salonId, customer(2), "قص", at("16:15")),
		).toEqual({
			ok: false,
			error: "taken",
		});
	});

	test("explains why it cannot book", async () => {
		const { salonId, calendar } = await setup();
		expect(
			await calendar.book(salonId, customer(1), "مساج", at("16:00")),
		).toEqual({
			ok: false,
			error: "unknown_service",
		});
		expect(
			await calendar.book(salonId, customer(1), "استشارة", at("16:00")),
		).toEqual({ ok: false, error: "not_bookable" });
		expect(
			await calendar.book(salonId, customer(1), "قص", at("17:30")),
		).toEqual({
			ok: false,
			error: "unavailable",
		});
	});

	test("does nothing when booking is off or not permitted", async () => {
		const off = await setup({
			booking: { ...settings.booking, enabled: false },
		});
		expect(await off.calendar.freeTimes(off.salonId, "قص", SUN)).toEqual({
			ok: false,
			error: "off",
		});
		const denied = await setup({}, { permitted: false, salon: "denied" });
		expect(
			await denied.calendar.book(
				denied.salonId,
				customer(1),
				"قص",
				at("16:00"),
			),
		).toEqual({ ok: false, error: "off" });
	});

	test("a service limit holds while other services still book (AC-3)", async () => {
		const { salonId, calendar } = await setup({
			booking: { ...settings.booking, capacity: 3 },
		});
		expect(
			(await calendar.book(salonId, customer(1), "ليزر", at("16:00"))).ok,
		).toBe(true);
		expect(
			await calendar.book(salonId, customer(2), "ليزر", at("16:15")),
		).toEqual({
			ok: false,
			error: "taken",
		});
		expect(
			(await calendar.book(salonId, customer(2), "قص", at("16:00"))).ok,
		).toBe(true);
	});

	test("a customer holds at most 3 upcoming bookings (FR-7)", async () => {
		const { salonId, calendar } = await setup({
			booking: { ...settings.booking, capacity: 5 },
		});
		for (const time of ["16:00", "16:15", "16:30"]) {
			expect(
				(await calendar.book(salonId, customer(1), "قص", at(time))).ok,
			).toBe(true);
		}
		expect(
			await calendar.book(salonId, customer(1), "قص", at("16:45")),
		).toEqual({
			ok: false,
			error: "limit",
		});
		expect(
			(await calendar.book(salonId, customer(2), "قص", at("16:45"))).ok,
		).toBe(true);
	});

	test("two parallel bookings for the last place leave exactly one (AC-8)", async () => {
		const { salonId, calendar } = await setup();
		const results = await Promise.all(
			[1, 2, 3, 4].map((n) =>
				calendar.book(salonId, customer(n), "قص", at("16:00")),
			),
		);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.error)).toEqual([
			"taken",
			"taken",
			"taken",
		]);
		expect(await calendar.list(salonId, at("00:00"), at("23:59"))).toHaveLength(
			1,
		);
	});

	test("moves a booking without counting it against itself", async () => {
		const { salonId, calendar, heard } = await setup();
		const booked = await calendar.book(salonId, customer(1), "قص", at("16:00"));
		if (!booked.ok) throw new Error("not booked");
		const moved = await calendar.move(salonId, booked.value.id, at("17:00"));
		expect(moved.ok && moved.value.startsAt).toEqual(at("17:00"));
		expect(moved.ok && moved.value.endsAt).toEqual(at("17:45"));
		expect(heard.at(-1)).toMatchObject({ action: "moved", by: "customer" });
		expect(
			(await calendar.book(salonId, customer(2), "قص", at("16:00"))).ok,
		).toBe(true);
		expect(await calendar.move(salonId, booked.value.id, at("16:00"))).toEqual({
			ok: false,
			error: "taken",
		});
	});

	test("cancels once, records who cancelled, and frees the time", async () => {
		const { salonId, calendar, heard } = await setup();
		const booked = await calendar.book(salonId, customer(1), "قص", at("16:00"));
		if (!booked.ok) throw new Error("not booked");
		const cancelled = await calendar.cancel(salonId, booked.value.id, "salon");
		expect(cancelled.ok && cancelled.value).toMatchObject({
			status: "cancelled",
			cancelledBy: "salon",
		});
		expect(heard.at(-1)).toMatchObject({ action: "cancelled", by: "salon" });
		expect(await calendar.cancel(salonId, booked.value.id, "customer")).toEqual(
			{
				ok: false,
				error: "not_found",
			},
		);
		expect(await calendar.upcoming(salonId, customer(1).jid)).toEqual([]);
		expect(
			(await calendar.book(salonId, customer(2), "قص", at("16:00"))).ok,
		).toBe(true);
		const day = await calendar.list(salonId, at("00:00"), at("23:59"));
		expect(day.map((b) => b.status)).toEqual(["cancelled", "confirmed"]);
	});

	test("one salon cannot touch another salon's booking (NFR-3)", async () => {
		const a = await setup();
		const b = await setup({}, { salon: "other" });
		const booked = await a.calendar.book(
			a.salonId,
			customer(1),
			"قص",
			at("16:00"),
		);
		if (!booked.ok) throw new Error("not booked");
		expect(
			await b.calendar.cancel(b.salonId, booked.value.id, "salon"),
		).toEqual({
			ok: false,
			error: "not_found",
		});
		expect(
			await b.calendar.move(b.salonId, booked.value.id, at("16:30")),
		).toEqual({
			ok: false,
			error: "not_found",
		});
		expect(await b.calendar.list(b.salonId, at("00:00"), at("23:59"))).toEqual(
			[],
		);
		expect(b.heard).toEqual([]);
	});

	test("upcoming lists only this customer's bookings that have not started", async () => {
		const { salonId, calendar } = await setup({
			booking: { ...settings.booking, capacity: 2 },
		});
		await calendar.book(salonId, customer(1), "قص", at("17:00"));
		await calendar.book(salonId, customer(1), "قص", at("16:00"));
		await calendar.book(salonId, customer(2), "قص", at("16:00"));
		const mine = await calendar.upcoming(salonId, customer(1).jid);
		expect(mine.map((b) => b.startsAt)).toEqual([at("16:00"), at("17:00")]);
		const later = new LocalCalendar(db, { now: () => at("16:30") });
		expect(await later.upcoming(salonId, customer(1).jid)).toHaveLength(1);
	});
});
