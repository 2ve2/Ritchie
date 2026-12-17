import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { closeDb, conversations, handoffs, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	conversationState,
	defaultAssistantSettings,
	type WhatsAppStatus,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { LocalCalendar } from "../booking/local-calendar.ts";
import type { BookingProvider } from "../booking/provider.ts";
import { seedSalon } from "../testing.ts";
import type { InboundKind } from "../whatsapp/inbound.ts";
import { saveMessage } from "../whatsapp/save-inbound.ts";
import type { GenerateReply, Reply, Tools, Turn } from "./gemini.ts";
import { Responder } from "./responder.ts";
import { saveAssistantSettings } from "./settings.ts";

const db = await openTestDb();
const HOUR = 60 * 60 * 1000;

const settings: AssistantSettings = {
	...defaultAssistantSettings,
	enabled: true,
	services: [
		{
			name: "قص",
			priceSar: 80,
			durationMinutes: null,
			maxAtOnce: null,
			note: "",
		},
	],
};

describe.skipIf(!db)("Responder", () => {
	if (!db) return;
	afterAll(() => closeDb(db));

	let clock: Date;
	let status: WhatsAppStatus;
	let sent: { jid: string; text: string }[];
	let asked: { system: string; turns: Turn[]; tools?: Tools }[];
	let replyWith: Reply | null;
	let n: number;

	beforeEach(async () => {
		await resetTestDb(db);
		clock = new Date("2027-03-10T12:00:00Z");
		status = "connected";
		sent = [];
		asked = [];
		replyWith = { text: "القص بـ ٨٠ ريال", handoff: null };
		n = 0;
	});

	const generate: GenerateReply = async (request) => {
		asked.push(request);
		return replyWith;
	};

	const responder = (
		gen: GenerateReply | null = generate,
		bookings?: BookingProvider,
	) =>
		new Responder({
			db,
			bookings,
			generate: gen,
			now: () => clock,
			quietMs: 15,
			whatsapp: {
				state: () => ({ status, phone: null }),
				// Like the manager: the reply is stored as the assistant's.
				send: async (salonId, jid, text) => {
					sent.push({ jid, text });
					const id = `OUT${n++}`;
					await saveMessage(db, salonId, {
						waMessageId: id,
						customerJid: jid,
						customerName: null,
						kind: "text",
						body: text,
						sentAt: clock,
						author: "assistant",
					});
					return id;
				},
			},
		});

	const customer = "966500000001@s.whatsapp.net";

	/** Stores a message and tells the responder, like the manager does. */
	const message = async (
		r: Responder,
		salonId: string,
		body: string | null,
		{
			author = "customer",
			kind = "text",
			sentAt = clock,
			jid = customer,
		}: {
			author?: "customer" | "salon";
			kind?: InboundKind;
			sentAt?: Date;
			jid?: string;
		} = {},
	) => {
		const conversationId = await saveMessage(db, salonId, {
			waMessageId: `IN${n++}`,
			customerJid: jid,
			customerName: null,
			kind,
			body,
			sentAt,
			author,
		});
		if (!conversationId) throw new Error("not stored");
		r.onMessage({ salonId, conversationId, author, sentAt });
		return conversationId;
	};

	const readySalon = async (
		overrides: Partial<typeof salons.$inferInsert> = {},
	) => {
		// The test clock is in 2027; keep the subscription well past it.
		const { salon } = await seedSalon(db, {
			subscriptionEndsAt: new Date("2030-01-01T00:00:00Z"),
		});
		if (Object.keys(overrides).length > 0) {
			await db.update(salons).set(overrides).where(eq(salons.id, salon.id));
		}
		await saveAssistantSettings(db, salon.id, settings);
		return salon;
	};

	test("answers a question with the salon's information (AC-1)", async () => {
		const salon = await readySalon();
		const r = responder();
		await message(r, salon.id, "بكم القص؟");
		await r.idle();

		expect(sent).toEqual([{ jid: customer, text: "القص بـ ٨٠ ريال" }]);
		expect(asked[0]?.system).toContain("- قص: 80 SAR");
		expect(asked[0]?.turns).toEqual([{ role: "customer", text: "بكم القص؟" }]);
	});

	test("a burst of messages gets one reply that sees all of them (AC-4)", async () => {
		const salon = await readySalon();
		const r = responder();
		await message(r, salon.id, "السلام عليكم");
		await message(r, salon.id, "عندي سؤال");
		await message(r, salon.id, "بكم القص؟");
		await r.idle();

		expect(sent).toHaveLength(1);
		expect(asked[0]?.turns).toEqual([
			{ role: "customer", text: "السلام عليكم\nعندي سؤال\nبكم القص؟" },
		]);
	});

	test("earlier replies are part of the conversation", async () => {
		const salon = await readySalon();
		const r = responder();
		await message(r, salon.id, "بكم القص؟");
		await r.idle();
		clock = new Date(clock.getTime() + 60_000);
		await message(r, salon.id, "طيب ومتى تفتحون؟");
		await r.idle();

		expect(sent).toHaveLength(2);
		expect(asked[1]?.turns).toEqual([
			{ role: "customer", text: "بكم القص؟" },
			{ role: "assistant", text: "القص بـ ٨٠ ريال" },
			{ role: "customer", text: "طيب ومتى تفتحون؟" },
		]);
	});

	test("after the salon writes from its phone, it stays silent until the pause ends (AC-5)", async () => {
		const salon = await readySalon();
		await saveAssistantSettings(db, salon.id, { ...settings, handoffHours: 1 });
		const r = responder();
		await message(r, salon.id, "السلام عليكم");
		await message(r, salon.id, "هلا، أنا من الصالون", { author: "salon" });
		await message(r, salon.id, "بكم القص؟");
		await r.idle();
		expect(sent).toEqual([]);

		clock = new Date(clock.getTime() + HOUR + 60_000);
		await message(r, salon.id, "موجودين؟");
		await r.idle();
		expect(sent).toHaveLength(1);
	});

	test("stops at the monthly message limit (AC-6)", async () => {
		const salon = await readySalon({ monthlyMessageLimit: 2 });
		const r = responder();
		for (const question of ["سؤال ١", "سؤال ٢", "سؤال ٣"]) {
			await message(r, salon.id, question);
			await r.idle();
			clock = new Date(clock.getTime() + 60_000);
		}
		expect(sent).toHaveLength(2);
	});

	test("at the conversation limit, customers already answered this month still get replies", async () => {
		const salon = await readySalon({ monthlyConversationLimit: 1 });
		const r = responder();
		await message(r, salon.id, "سؤال");
		await r.idle();
		clock = new Date(clock.getTime() + 60_000);
		await message(r, salon.id, "سؤال", { jid: "966500000002@s.whatsapp.net" });
		await r.idle();
		clock = new Date(clock.getTime() + 60_000);
		await message(r, salon.id, "سؤال ثاني");
		await r.idle();

		expect(sent.map((s) => s.jid)).toEqual([customer, customer]);
	});

	test.each([
		["the assistant is off", { enabled: false }],
		["no Gemini key", { noKey: true }],
		["WhatsApp is not connected", { status: "disconnected" as const }],
		["the salon is suspended", { suspended: true }],
	])("no reply when %s (AC-7)", async (_label, when) => {
		const salon = await readySalon(
			"suspended" in when ? { suspended: true } : {},
		);
		if ("enabled" in when) {
			await saveAssistantSettings(db, salon.id, {
				...settings,
				enabled: false,
			});
		}
		if ("status" in when) status = when.status;
		const r = responder("noKey" in when ? null : generate);
		await message(r, salon.id, "بكم القص؟");
		await r.idle();
		expect(sent).toEqual([]);
	});

	test("answers missed messages under 24 hours old, not older ones (AC-8)", async () => {
		const salon = await readySalon();
		const r = responder();
		await message(r, salon.id, "قديمة", {
			sentAt: new Date(clock.getTime() - 25 * HOUR),
		});
		await r.idle();
		expect(sent).toEqual([]);

		await message(r, salon.id, "من ساعتين", {
			jid: "966500000002@s.whatsapp.net",
			sentAt: new Date(clock.getTime() - 2 * HOUR),
		});
		await r.idle();
		expect(sent).toHaveLength(1);
	});

	test("voice notes and images get no reply (AC-8)", async () => {
		const salon = await readySalon();
		const r = responder();
		await message(r, salon.id, null, { kind: "audio" });
		await message(r, salon.id, "صورة", {
			kind: "image",
			jid: "966500000002@s.whatsapp.net",
		});
		await r.idle();
		expect(sent).toEqual([]);
		expect(asked).toEqual([]);
	});

	test("a Gemini failure sends nothing and breaks nothing", async () => {
		const salon = await readySalon();
		replyWith = null;
		const r = responder();
		await message(r, salon.id, "بكم القص؟");
		await r.idle();
		expect(sent).toEqual([]);

		replyWith = { text: "تمام", handoff: null };
		clock = new Date(clock.getTime() + 60_000);
		await message(r, salon.id, "؟");
		await r.idle();
		expect(sent).toHaveLength(1);
	});

	test("one salon's failure does not stop another's replies (NFR-3)", async () => {
		const broken = await readySalon();
		const { salon: other } = await seedSalon(db, {
			username: "other",
			subscriptionEndsAt: new Date("2030-01-01T00:00:00Z"),
		});
		await saveAssistantSettings(db, other.id, settings);
		const errors = spyOn(console, "error").mockImplementation(() => {});
		const r = new Responder({
			db,
			now: () => clock,
			quietMs: 15,
			generate,
			whatsapp: {
				state: () => ({ status: "connected", phone: null }),
				send: async (salonId, jid, text) => {
					if (salonId === broken.id) throw new Error("socket closed");
					sent.push({ jid, text });
					return "OK";
				},
			},
		});
		await message(r, broken.id, "؟");
		await message(r, other.id, "؟");
		await r.idle();
		const logged = JSON.stringify(errors.mock.calls);
		errors.mockRestore();

		expect(sent).toHaveLength(1);
		expect(logged).not.toContain("966500000001");
	});

	test("the pause is stored on the conversation", async () => {
		const salon = await readySalon();
		const r = responder();
		const id = await message(r, salon.id, "من الصالون", { author: "salon" });
		await r.idle();
		await Bun.sleep(20);
		const [row] = await db
			.select({ pausedUntil: conversations.pausedUntil })
			.from(conversations)
			.where(eq(conversations.id, id));
		expect(row?.pausedUntil?.toISOString()).toBe(
			new Date(clock.getTime() + 24 * HOUR).toISOString(),
		);
	});

	const stateOf = async (conversationId: string) => {
		const [row] = await db
			.select()
			.from(conversations)
			.where(eq(conversations.id, conversationId));
		if (!row) throw new Error("no conversation");
		return { state: conversationState(row, clock), reason: row.handoffReason };
	};

	test("a handoff sends the reply, needs the salon, and silences the assistant (004 AC-3)", async () => {
		const salon = await readySalon();
		const r = responder();
		replyWith = { text: "بيرد عليك أحد من الفريق قريب", handoff: "booking" };
		const id = await message(r, salon.id, "ابي احجز بكرة الساعة ٥");
		await r.idle();

		expect(sent.map((s) => s.text)).toEqual(["بيرد عليك أحد من الفريق قريب"]);
		expect(await stateOf(id)).toEqual({
			state: "needs_reply",
			reason: "booking",
		});
		const logged = await db.select().from(handoffs);
		expect(logged.map((h) => [h.conversationId, h.reason])).toEqual([
			[id, "booking"],
		]);

		replyWith = { text: "لا يجب أن يرسل", handoff: null };
		clock = new Date(clock.getTime() + 60_000);
		await message(r, salon.id, "موجودين؟");
		await r.idle();
		expect(sent).toHaveLength(1);
	});

	test("the salon replying from its phone clears needs reply (004 AC-4)", async () => {
		const salon = await readySalon();
		const r = responder();
		replyWith = { text: "بيرد عليك أحد", handoff: "human_requested" };
		const id = await message(r, salon.id, "ابي اكلم موظفة");
		await r.idle();
		expect((await stateOf(id)).state).toBe("needs_reply");

		await message(r, salon.id, "هلا، معك نورة", { author: "salon" });
		await r.idle();
		await Bun.sleep(20);
		expect(await stateOf(id)).toEqual({ state: "salon", reason: null });
	});

	test("after the handoff hours the assistant answers again (004 AC-6)", async () => {
		const salon = await readySalon();
		await saveAssistantSettings(db, salon.id, { ...settings, handoffHours: 1 });
		const r = responder();
		replyWith = { text: "بيرد عليك أحد", handoff: "unknown_answer" };
		const id = await message(r, salon.id, "عندكم مساج؟");
		await r.idle();

		clock = new Date(clock.getTime() + HOUR + 60_000);
		expect((await stateOf(id)).state).toBe("assistant");
		replyWith = { text: "القص بـ ٨٠ ريال", handoff: null };
		await message(r, salon.id, "طيب بكم القص؟");
		await r.idle();
		expect(sent.map((s) => s.text)).toEqual([
			"بيرد عليك أحد",
			"القص بـ ٨٠ ريال",
		]);
	});

	test("a handoff and the reply are announced to open dashboards (004 FR-8, FR-9)", async () => {
		const salon = await readySalon();
		const heard: unknown[] = [];
		const r = new Responder({
			db,
			generate,
			now: () => clock,
			quietMs: 15,
			events: { publish: (salonId, event) => heard.push([salonId, event]) },
			whatsapp: {
				state: () => ({ status: "connected", phone: null }),
				send: async () => "OUT",
			},
		});
		replyWith = { text: "بيرد عليك أحد", handoff: "complaint" };
		const id = await message(r, salon.id, "زعلانة منكم");
		await r.idle();
		expect(heard).toEqual([
			[
				salon.id,
				{
					type: "handoff",
					conversationId: id,
					customer: "+966500000001",
					reason: "complaint",
				},
			],
			[salon.id, { type: "conversation", conversationId: id }],
		]);
	});

	describe("booking (spec 005)", () => {
		// The test clock is Wednesday 2027-03-10, 15:00 in Riyadh.
		const bookable: AssistantSettings = {
			...settings,
			services: [
				{
					name: "قص",
					priceSar: 80,
					durationMinutes: 45,
					maxAtOnce: null,
					note: "",
				},
			],
			hours: { thu: { open: "16:00", close: "22:00" } },
			booking: { enabled: true, capacity: 1, daysAhead: 30, noticeHours: 2 },
		};
		let salonCount = 0;
		const bookingSalon = async (
			change: Partial<AssistantSettings> = {},
			featureBooking = true,
		) => {
			const { salon } = await seedSalon(db, {
				username: `booking${salonCount++}`,
				subscriptionEndsAt: new Date("2030-01-01T00:00:00Z"),
			});
			await db
				.update(salons)
				.set({ featureBooking })
				.where(eq(salons.id, salon.id));
			await saveAssistantSettings(db, salon.id, { ...bookable, ...change });
			return salon;
		};
		const calendar = () => new LocalCalendar(db, { now: () => clock });

		test("books through the tools, and the next reply knows the booking (FR-4, FR-6)", async () => {
			const salon = await bookingSalon();
			const bookings = calendar();
			const results: unknown[] = [];
			const r = responder(async (request) => {
				asked.push(request);
				if (asked.length === 1 && request.tools) {
					results.push(
						await request.tools.call("find_free_times", {
							service: "قص",
							date: "2027-03-11",
						}),
					);
					results.push(
						await request.tools.call("book", {
							service: "قص",
							date: "2027-03-11",
							time: "16:00",
						}),
					);
				}
				return { text: "تم الحجز", handoff: null };
			}, bookings);

			await message(r, salon.id, "أبي أحجز قص بكرة الساعة ٤");
			await r.idle();
			expect(sent).toEqual([{ jid: customer, text: "تم الحجز" }]);
			expect(asked[0]?.system).toContain("Bookable services: قص.");
			expect(asked[0]?.system).toContain("Thursday 2027-03-11");
			expect(results[0]).toMatchObject({ weekday: "Thursday" });
			expect(JSON.stringify(results[0])).toContain('"times":["16:00","16:15",');
			expect(results[1]).toMatchObject({
				booked: {
					ref: "b1",
					service: "قص",
					date: "2027-03-11",
					start: "16:00",
					end: "16:45",
				},
			});

			const mine = await bookings.upcoming(salon.id, customer);
			expect(mine).toHaveLength(1);
			expect(mine[0]?.conversationId).not.toBeNull();

			clock = new Date(clock.getTime() + 60_000);
			await message(r, salon.id, "شكراً");
			await r.idle();
			expect(asked[1]?.system).toContain(
				"- b1: قص, Thursday 2027-03-11, 16:00–16:45",
			);
		});

		test("if Gemini fails after booking, the customer still gets a fixed confirmation (NFR-4)", async () => {
			const salon = await bookingSalon();
			const r = responder(async (request) => {
				await request.tools?.call("book", {
					service: "قص",
					date: "2027-03-11",
					time: "16:00",
				});
				return null;
			}, calendar());
			await message(r, salon.id, "احجزي لي قص بكرة الساعة ٤");
			await r.idle();
			expect(sent).toEqual([
				{
					jid: customer,
					text: "تم حجز موعدك: قص، الخميس 11 مارس، الساعة 4:00 م.",
				},
			]);
		});

		test("if Gemini fails without a booking change, nothing is sent", async () => {
			const salon = await bookingSalon();
			const r = responder(async (request) => {
				await request.tools?.call("find_free_times", {
					service: "قص",
					date: "2027-03-11",
				});
				return null;
			}, calendar());
			await message(r, salon.id, "متى عندكم بكرة؟");
			await r.idle();
			expect(sent).toEqual([]);
		});

		test("without the permission, the switch, or a calendar, booking is handed off (FR-8)", async () => {
			const cases = [
				{ salon: await bookingSalon({}, false), bookings: calendar() },
				{
					salon: await bookingSalon({
						booking: { ...bookable.booking, enabled: false },
					}),
					bookings: calendar(),
				},
				{ salon: await bookingSalon(), bookings: undefined },
			];
			for (const [i, { salon, bookings }] of cases.entries()) {
				const r = responder(generate, bookings);
				await message(r, salon.id, "أبي أحجز", {
					jid: `96650000010${i}@s.whatsapp.net`,
				});
				await r.idle();
			}
			expect(asked).toHaveLength(3);
			for (const request of asked) {
				expect(request.tools).toBeUndefined();
				expect(request.system).toContain("You cannot do that yourself.");
				expect(request.system).not.toContain("Bookable services");
			}
		});
	});
});
