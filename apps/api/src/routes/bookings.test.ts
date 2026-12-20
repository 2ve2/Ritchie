import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, conversations, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	type BookingDto,
	defaultAssistantSettings,
	platformInstant,
	type SalonEvent,
	type WhatsAppStatus,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { createApp } from "../app.ts";
import { saveAssistantSettings } from "../assistant/settings.ts";
import { LocalCalendar } from "../booking/local-calendar.ts";
import type { Customer } from "../booking/provider.ts";
import { SalonEvents } from "../events.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";
import { noWhatsApp } from "../whatsapp/port.ts";

const db = await openTestDb();

// "Now" is Saturday 2026-12-19, 09:00 in Riyadh.
const now = platformInstant("2026-12-19", "09:00");
const day = { open: "10:00", close: "22:00" };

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
	],
	hours: { sat: day, sun: day, mon: day },
	booking: { enabled: true, capacity: 5, daysAhead: 30, noticeHours: 2 },
};

const ana = {
	jid: "966500000001@s.whatsapp.net",
	name: "أنا",
	conversationId: null,
};
const noName = {
	jid: "966500000002@s.whatsapp.net",
	name: null,
	conversationId: null,
};

describe.skipIf(!db)("booking routes", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	const setup = async ({
		permitted = true,
		status = "connected" as WhatsAppStatus,
		username = "salon",
	} = {}) => {
		const events = new SalonEvents();
		const sent: { jid: string; text: string }[] = [];
		const app = createApp({
			db,
			events,
			now: () => now,
			whatsapp: {
				...noWhatsApp,
				state: () => ({ status, phone: null }),
				send: async (_salonId, jid, text) => {
					sent.push({ jid, text });
					return "OUT1";
				},
			},
		});
		const { salon, password } = await seedSalon(db, { username });
		await db
			.update(salons)
			.set({ featureBooking: permitted })
			.where(eq(salons.id, salon.id));
		await saveAssistantSettings(db, salon.id, settings);
		const heard: SalonEvent[] = [];
		events.subscribe(salon.id, (e) => heard.push(e));
		const cookie = sessionCookie(
			await app.request("/api/auth/login", postJson({ username, password })),
		);
		const get = (path: string) =>
			app.request(`/api/salon${path}`, { headers: { cookie } });
		const post = (path: string) =>
			app.request(`/api/salon${path}`, { method: "POST", headers: { cookie } });
		// Bookings made while booking is on, as the assistant would.
		const calendar = new LocalCalendar(db, { now: () => now });
		const book = async (customer: Customer, date: string, time: string) => {
			await db
				.update(salons)
				.set({ featureBooking: true })
				.where(eq(salons.id, salon.id));
			const result = await calendar.book(
				salon.id,
				customer,
				"قص",
				platformInstant(date, time),
			);
			await db
				.update(salons)
				.set({ featureBooking: permitted })
				.where(eq(salons.id, salon.id));
			if (!result.ok) throw new Error(result.error);
			return result.value;
		};
		return { app, salon, get, post, book, sent, heard, calendar };
	};

	test("lists bookings by day, earliest first, cancelled included (FR-9)", async () => {
		const { get, book, calendar, salon } = await setup();
		const later = await book(ana, "2026-12-21", "10:00");
		const today = await book(noName, "2026-12-19", "18:00");
		const cancelled = await book(ana, "2026-12-20", "12:00");
		await calendar.cancel(salon.id, cancelled.id, "customer");

		const all = await get("/bookings");
		expect(all.status).toBe(200);
		const { bookings } = (await all.json()) as { bookings: BookingDto[] };
		expect(bookings.map((b) => b.id)).toEqual([
			today.id,
			cancelled.id,
			later.id,
		]);
		expect(bookings[0]).toEqual({
			id: today.id,
			conversationId: null,
			customer: "+966500000002",
			serviceName: "قص",
			durationMinutes: 45,
			priceSar: 80,
			startsAt: "2026-12-19T15:00:00.000Z",
			endsAt: "2026-12-19T15:45:00.000Z",
			status: "confirmed",
			cancelledBy: null,
			reminder: null,
		});
		expect(bookings[1]).toMatchObject({
			customer: "أنا",
			status: "cancelled",
			cancelledBy: "customer",
		});

		const sunday = (await (
			await get("/bookings?from=2026-12-20&days=1")
		).json()) as { bookings: BookingDto[] };
		expect(sunday.bookings.map((b) => b.id)).toEqual([cancelled.id]);

		expect((await get("/bookings?from=20-12-2026")).status).toBe(400);
		expect((await get("/bookings?days=90")).status).toBe(400);
	});

	test("the salon cancels; the customer is told on WhatsApp (FR-10, AC-6)", async () => {
		const { post, book, sent, heard } = await setup();
		const booking = await book(ana, "2026-12-19", "16:00");

		const res = await post(`/bookings/${booking.id}/cancel`);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			booking: { id: booking.id, status: "cancelled", cancelledBy: "salon" },
			notified: true,
		});
		await Bun.sleep(0);
		expect(sent).toEqual([
			{
				jid: ana.jid,
				text: "نعتذر منك، تم إلغاء موعدك: قص، السبت 19 ديسمبر، الساعة 4:00 م. لحجز وقت آخر راسلنا هنا.",
			},
		]);
		expect(heard).toContainEqual({
			type: "booking",
			bookingId: booking.id,
			action: "cancelled",
			by: "salon",
			customer: "أنا",
			serviceName: "قص",
			startsAt: "2026-12-19T13:00:00.000Z",
		});

		expect((await post(`/bookings/${booking.id}/cancel`)).status).toBe(404);
		expect(sent).toHaveLength(1);
	});

	test("after the salon cancels, the conversation waits for the salon and the assistant is silent (FR-10, AC-6)", async () => {
		const { salon, post, book, heard } = await setup({
			status: "disconnected",
		});
		const [conversation] = await db
			.insert(conversations)
			.values({ salonId: salon.id, customerJid: ana.jid, lastMessageAt: now })
			.returning();
		if (!conversation) throw new Error("no conversation");
		const booking = await book(ana, "2026-12-19", "16:00");

		expect((await post(`/bookings/${booking.id}/cancel`)).status).toBe(200);
		const [held] = await db
			.select()
			.from(conversations)
			.where(eq(conversations.id, conversation.id));
		expect(held).toMatchObject({
			needsReplySince: now,
			handoffReason: "booking",
			pausedUntil: new Date(
				now.getTime() + defaultAssistantSettings.handoffHours * 3_600_000,
			),
		});
		expect(heard).toContainEqual({
			type: "conversation",
			conversationId: conversation.id,
		});
	});

	test("with WhatsApp disconnected the booking is still cancelled, and the page is told", async () => {
		const { post, book, sent } = await setup({ status: "disconnected" });
		const booking = await book(ana, "2026-12-19", "16:00");
		const res = await post(`/bookings/${booking.id}/cancel`);
		expect(await res.json()).toMatchObject({
			booking: { status: "cancelled" },
			notified: false,
		});
		expect(sent).toEqual([]);
	});

	test("without the permission, or for another salon's booking, it is not found (NFR-3)", async () => {
		const denied = await setup({ permitted: false });
		const booking = await denied.book(ana, "2026-12-19", "16:00");
		expect((await denied.get("/bookings")).status).toBe(404);
		expect((await denied.post(`/bookings/${booking.id}/cancel`)).status).toBe(
			404,
		);

		const other = await setup({ username: "other" });
		expect((await other.post(`/bookings/${booking.id}/cancel`)).status).toBe(
			404,
		);
		expect((await other.post("/bookings/not-a-uuid/cancel")).status).toBe(404);
		const { bookings } = (await (await other.get("/bookings")).json()) as {
			bookings: BookingDto[];
		};
		expect(bookings).toEqual([]);
	});

	test("the salon home counts today's confirmed bookings (FR-12)", async () => {
		const { get, book, calendar, salon } = await setup();
		await book(ana, "2026-12-19", "16:00");
		const gone = await book(noName, "2026-12-19", "17:00");
		await book(noName, "2026-12-20", "17:00");
		await calendar.cancel(salon.id, gone.id, "customer");
		const home = (await (await get("")).json()) as { bookingsToday: number };
		expect(home.bookingsToday).toBe(1);
	});

	test("the platform owner sees each salon's bookings this month, as a count only (FR-13, AC-9)", async () => {
		const { app, book } = await setup();
		await book(ana, "2026-12-19", "16:00");
		await book(noName, "2026-12-20", "16:00");
		const owner = await seedOwner(db);
		const cookie = sessionCookie(
			await app.request(
				"/api/auth/login",
				postJson({ username: owner.username, password: owner.password }),
			),
		);
		const res = await app.request("/api/owner/salons", { headers: { cookie } });
		const { salons: list } = (await res.json()) as {
			salons: { bookings: number }[];
		};
		expect(list.map((s) => s.bookings)).toEqual([2]);
		expect(
			(await app.request("/api/salon/bookings", { headers: { cookie } }))
				.status,
		).toBe(403);
	});
});
