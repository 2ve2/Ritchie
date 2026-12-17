import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { bookings, closeDb, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	defaultAssistantSettings,
	platformInstant,
	type WhatsAppStatus,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { saveAssistantSettings } from "../assistant/settings.ts";
import { SalonEvents } from "../events.ts";
import { seedSalon } from "../testing.ts";
import { LocalCalendar } from "./local-calendar.ts";
import { Reminders, type Timers } from "./reminders.ts";

const db = await openTestDb();

const day = { open: "08:00", close: "23:00" };
const settings: AssistantSettings = {
	...defaultAssistantSettings,
	services: [
		{
			name: "قص",
			priceSar: 80,
			durationMinutes: 45,
			maxAtOnce: null,
			note: "",
		},
	],
	hours: {
		sat: day,
		sun: day,
		mon: day,
		tue: day,
		wed: day,
		thu: day,
		fri: day,
	},
	booking: { enabled: true, capacity: 5, daysAhead: 60, noticeHours: 0 },
	reminders: { enabled: true, hoursBefore: 24 },
};

const noura = {
	jid: "966500000001@s.whatsapp.net",
	name: "نورة",
	conversationId: null,
};
const sara = { ...noura, jid: "966500000002@s.whatsapp.net", name: "سارة" };

// Saturday 2026-12-19, Sunday 20, Monday 21 (Riyadh).
const at = (date: string, time: string) => platformInstant(date, time);

/** Timers on a fake clock: `advance` runs what falls due on the way, in order. */
class FakeTimers implements Timers {
	#queue = new Map<number, { at: number; run: () => void }>();
	#next = 0;
	constructor(readonly clock: { now: number }) {}
	set(run: () => void, ms: number) {
		const id = ++this.#next;
		this.#queue.set(id, { at: this.clock.now + ms, run });
		return id;
	}
	clear(handle: unknown) {
		this.#queue.delete(handle as number);
	}
	advance(to: Date) {
		for (;;) {
			const due = [...this.#queue].filter(([, t]) => t.at <= to.getTime());
			const first = due.sort(([, a], [, b]) => a.at - b.at)[0];
			if (!first) break;
			this.#queue.delete(first[0]);
			this.clock.now = Math.max(this.clock.now, first[1].at);
			first[1].run();
		}
		this.clock.now = to.getTime();
	}
}

describe.skipIf(!db)("Reminders", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	const setup = async ({
		start = at("2026-12-19", "09:00"),
		change = {} as Partial<AssistantSettings>,
		features = { featureBooking: true, featureReminders: true },
		limit = null as number | null,
	} = {}) => {
		const clock = { now: start.getTime() };
		const now = () => new Date(clock.now);
		const timers = new FakeTimers(clock);
		const { salon } = await seedSalon(db, {
			name: "صالون لمسة",
			subscriptionEndsAt: new Date("2028-01-01T00:00:00Z"),
		});
		await db
			.update(salons)
			.set({ ...features, monthlyMessageLimit: limit })
			.where(eq(salons.id, salon.id));
		await saveAssistantSettings(db, salon.id, { ...settings, ...change });
		const events = new SalonEvents();
		const calendar = new LocalCalendar(db, { events, now });
		const sent: { jid: string; text: string }[] = [];
		const whatsapp = {
			status: "connected" as WhatsAppStatus,
			failing: false,
			state: () => ({ status: whatsapp.status, phone: null }),
			send: async (_salonId: string, jid: string, text: string) => {
				if (whatsapp.failing) throw new Error("send failed");
				sent.push({ jid, text });
				return "OUT1";
			},
		};
		const make = () =>
			new Reminders({
				db,
				whatsapp,
				events,
				now,
				timers,
				catchUpDelayMs: 60_000,
			});
		const reminders = make();
		const book = async (customer: typeof noura, start: Date) => {
			const result = await calendar.book(salon.id, customer, "قص", start);
			if (!result.ok) throw new Error(result.error);
			await reminders.idle();
			return result.value;
		};
		const advance = async (to: Date, r = reminders) => {
			timers.advance(to);
			await r.idle();
		};
		const stateOf = async (id: string) => {
			const [row] = await db
				.select({ reminder: bookings.reminder })
				.from(bookings)
				.where(eq(bookings.id, id));
			return row?.reminder;
		};
		return {
			salonId: salon.id,
			calendar,
			reminders,
			make,
			book,
			advance,
			sent,
			whatsapp,
			clock,
			stateOf,
		};
	};

	test("sends the fixed reminder at the hours before, once (AC-1, FR-5)", async () => {
		const { book, advance, sent, stateOf, reminders } = await setup();
		const booking = await book(noura, at("2026-12-20", "16:00"));
		expect(reminders.pending()).toEqual([booking.id]);

		await advance(at("2026-12-19", "15:59"));
		expect(sent).toEqual([]);
		await advance(at("2026-12-19", "16:00"));
		expect(sent).toEqual([
			{
				jid: noura.jid,
				text: "تذكير بموعدك في صالون لمسة: قص، الأحد 20 ديسمبر، الساعة 4:00 م. للتغيير أو الإلغاء راسلنا هنا.",
			},
		]);
		expect(await stateOf(booking.id)).toBe("sent");
		await advance(at("2026-12-20", "15:00"));
		expect(sent).toHaveLength(1);
	});

	test("a booking made inside the hours before gets no reminder (AC-2, FR-3)", async () => {
		const { book, advance, sent, reminders } = await setup();
		await book(noura, at("2026-12-19", "17:00"));
		expect(reminders.pending()).toEqual([]);
		await advance(at("2026-12-19", "16:59"));
		expect(sent).toEqual([]);
	});

	test("cancelled is not reminded; moved is reminded for its new time, even after a reminder (AC-3, FR-4)", async () => {
		const { salonId, calendar, book, advance, sent, stateOf, reminders } =
			await setup();
		const gone = await book(sara, at("2026-12-20", "18:00"));
		await calendar.cancel(salonId, gone.id, "customer");
		await reminders.idle();

		const moving = await book(noura, at("2026-12-20", "16:00"));
		await advance(at("2026-12-19", "16:00"));
		expect(sent.map((s) => s.jid)).toEqual([noura.jid]);

		await advance(at("2026-12-19", "17:00"));
		const moved = await calendar.move(
			salonId,
			moving.id,
			at("2026-12-21", "12:00"),
		);
		expect(moved.ok).toBe(true);
		await reminders.idle();
		expect(await stateOf(moving.id)).toBeNull();
		expect(reminders.pending()).toEqual([moving.id]);

		await advance(at("2026-12-20", "11:59"));
		expect(sent).toHaveLength(1);
		await advance(at("2026-12-20", "12:00"));
		expect(sent).toHaveLength(2);
		expect(sent[1]?.text).toContain("الاثنين 21 ديسمبر، الساعة 12:00 م");
		expect(sent.map((s) => s.jid)).not.toContain(sara.jid);
	});

	test("changing the hours before replans pending reminders (AC-4)", async () => {
		const { salonId, book, advance, sent, reminders } = await setup();
		await book(noura, at("2026-12-20", "16:00"));
		await saveAssistantSettings(db, salonId, {
			...settings,
			reminders: { enabled: true, hoursBefore: 2 },
		});
		reminders.salonChanged(salonId);
		await reminders.idle();

		await advance(at("2026-12-19", "16:00"));
		expect(sent).toEqual([]);
		await advance(at("2026-12-20", "14:00"));
		expect(sent).toHaveLength(1);
	});

	test("without the permission or with reminders off, nothing is planned or sent (AC-5, FR-2)", async () => {
		const off = await setup({
			change: { reminders: { enabled: false, hoursBefore: 24 } },
		});
		await off.book(noura, at("2026-12-20", "16:00"));
		expect(off.reminders.pending()).toEqual([]);
		await resetTestDb(db);

		const denied = await setup({
			features: { featureBooking: true, featureReminders: false },
		});
		await denied.book(noura, at("2026-12-20", "16:00"));
		expect(denied.reminders.pending()).toEqual([]);
		await denied.advance(at("2026-12-20", "15:00"));
		expect([...off.sent, ...denied.sent]).toEqual([]);
	});

	test("a permission taken away before the reminder is due stops it", async () => {
		const { salonId, book, advance, sent, stateOf } = await setup();
		const booking = await book(noura, at("2026-12-20", "16:00"));
		await db
			.update(salons)
			.set({ featureReminders: false })
			.where(eq(salons.id, salonId));
		await advance(at("2026-12-19", "16:00"));
		expect(sent).toEqual([]);
		expect(await stateOf(booking.id)).toBeNull();
	});

	test("a reminder missed while the server was down is sent once, if the start is an hour away (AC-6, FR-7, NFR-2)", async () => {
		const {
			calendar,
			salonId,
			reminders,
			make,
			advance,
			sent,
			clock,
			stateOf,
		} = await setup({ start: at("2026-12-18", "08:00") });
		reminders.shutdown(); // The server goes down.
		const later = await calendar.book(
			salonId,
			noura,
			"قص",
			at("2026-12-19", "12:00"),
		);
		const soon = await calendar.book(
			salonId,
			sara,
			"قص",
			at("2026-12-19", "09:30"),
		);
		if (!later.ok || !soon.ok) throw new Error("booking failed");

		// Back up at 08:40 on the day, after both reminders were due.
		clock.now = at("2026-12-19", "08:40").getTime();
		const first = make();
		const second = make(); // Two runs racing for the same reminder.
		await Promise.all([first.start(), second.start()]);
		expect(first.pending()).toEqual([later.value.id]);
		await advance(at("2026-12-19", "08:41"), first);
		await second.idle();
		expect(sent.map((s) => s.jid)).toEqual([noura.jid]);
		expect(await stateOf(later.value.id)).toBe("sent");
		expect(await stateOf(soon.value.id)).toBeNull();

		const third = make();
		await third.start();
		expect(third.pending()).toEqual([]);
	});

	test("with WhatsApp disconnected the reminder is marked and not retried (FR-8)", async () => {
		const { book, advance, sent, stateOf, whatsapp, make } = await setup();
		const booking = await book(noura, at("2026-12-20", "16:00"));
		whatsapp.status = "disconnected";
		await advance(at("2026-12-19", "16:00"));
		expect(sent).toEqual([]);
		expect(await stateOf(booking.id)).toBe("failed");

		whatsapp.status = "connected";
		const restarted = make();
		await restarted.start();
		expect(restarted.pending()).toEqual([]);
	});

	test("a failed send is marked failed, and the monthly message limit is kept (NFR-3)", async () => {
		const failing = await setup();
		const one = await failing.book(noura, at("2026-12-20", "16:00"));
		failing.whatsapp.failing = true;
		await failing.advance(at("2026-12-19", "16:00"));
		expect(await failing.stateOf(one.id)).toBe("failed");
		await resetTestDb(db);

		const limited = await setup({ limit: 0 });
		const two = await limited.book(noura, at("2026-12-20", "16:00"));
		await limited.advance(at("2026-12-19", "16:00"));
		expect(limited.sent).toEqual([]);
		expect(await limited.stateOf(two.id)).toBe("failed");
	});

	test("waits longer than one timer can, in steps", async () => {
		const { book, advance, sent } = await setup();
		await book(noura, at("2027-02-01", "16:00"));
		await advance(at("2027-01-31", "15:59"));
		expect(sent).toEqual([]);
		await advance(at("2027-01-31", "16:00"));
		expect(sent).toHaveLength(1);
	});
});
